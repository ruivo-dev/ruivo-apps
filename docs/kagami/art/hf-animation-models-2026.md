# Sprite animation with open models / Hugging Face — Dec 2026 notes

Short answer to "what are people using these days for sprite sheets / could a
Hugging Face model be the answer for the animations?"

## What we actually ran on this machine (KAGAMI 9.0, Dec 2026)

- **RD Flow 64** locally on the M1 (16 GB, MPS, Python 3.12): weights downloaded
  once (~6.8 GB, ~2 min); cached load ~30–40 s; **4 candidate 64×64 sprites per
  prompt in ~60 s** (prompt read 17 s + draw 60 s; prompt device MPS).
- Generated and shipped (see `apps/kagami/assets/rdflow/CREDITS.md` and
  `scripts/kagami-rdflow-art.py`):
  - **Patron god portraits** — Kiku (fox spirit, seed 13), Mirror (moon
    priestess with silver mirror, seed 33), Widow (bell–spider goddess with
    gold bells, seed 53). Shown at 2× in the boon draft "Blessing of …" panel
    and in dialogue.
  - **Hina key art** — silver ponytail, crimson haori, navy hakama, katana,
    sakura petals (seed 74). Replaces the 3× gameplay-sprite poster on the
    title and ending screens (3–4× nearest).
  - **Bespoke event illustrations** — lantern fox, moon forge, mirror bargain,
    drawn at 2× in the event panel.
- **Not yet run locally**: Wan 2.2 pixel-animate (too heavy for 16 GB M1 and
  30 GB free disk at this time); next step for real 6–8 frame attack/dash
  sheets if a 24 GB GPU / cloud ComfyUI is available.

## TL;DR

1. **Hosted pixel-native tools** are still what most indies use for finished
   pixel sheets: **PixelLab** (4/8-direction characters, skeleton + text
   animation, Aseprite extension) and **Retro Diffusion** (pixel-grid models,
   animation presets, API/MCP, Aseprite extension). Both are proprietary and
   paid-per-use; good when you want sheets now.
2. **The open-weight 2026 stack** (Hugging Face / ComfyUI):
   - **Still sprites**: **FLUX.2 [klein] 4B** (Apache 2.0) or **Qwen-Image**
     (2512 Apache 2.0; avoid Qwen-Image 2.1 = research-only) or **Z-Image
     Turbo** (Apache 2.0 reported) + a pixel-art LoRA
     (`Limbicnation/pixel-art-lora`, `prithivMLmods/Qwen-Image-2512-Pixel-Art-LoRA`,
     `nerijs/pixel-art-xl` for legacy SDXL).
     **RD Flow 64** (`Retro-Diffusion/rd-flow-64`) is a native 64×64 pixel model
     with real palette + alpha — **Hugging Face weights are non-commercial**
     (outputs are yours), so it is legal for this hobby project and is a great
     anchor-sprite generator, but not for a commercial release.
   - **Animation**: the open-source answer in 2026 is **video-model → frames →
     pixel re-draw/grid recovery**, not "generate a whole sheet from a prompt".
     **Wan 2.2** (Apache 2.0; TI2V-5B fits ~8 GB with offload, A14B around
     16–24 GB) has a real LoRA ecosystem for sprites:
     - `styly-agents/Wan2-2-pixel-animate` — image-to-video LoRA that turns a
       static pixel character into animated sprite sequences (up to ~2 s @16fps,
       ComfyUI workflow in the card).
     - `Teluv/Wan_Video_Attack_Sprite_Animation` — side-view attack animation /
       sprite-FX LoRA.
     - `Alex995647/loras-wan-2.2` → `wan2-2-pixel-style-attack-sprite-animation-lora`.
     - For **designed key poses** (attack combos), the other route is
       **Qwen-Image-Edit-2511** (Apache 2.0) + DWPose/OpenPose skeletons per
       frame, then pixel-snap. It gives exact poses but drifts frame-to-frame;
       video models are more temporally stable for cycles (idle/walk/run).
   - **Cleanup is the quality-critical step**: `proper-pixel-art` (grid + shared
     palette recovery, sequence mode), `unfake` (MIT), `PixelOE` (Apache 2.0),
     BiRefNet/BEN2 for alpha matting; finish in **Pixelorama** (free).
   - **Reference code** to copy: `cueqzapper/pixel-video-sprites` (Wan 2.2 →
     pixel re-draw → shared-palette grid → aligned sheet), `zenith4eva/sprite-studio`
     (Video → Sheet web tool), `themessie/comfy-sprite-lab` (Qwen design sheets +
     Wan 2.2 walk loops → 48×64 four-direction sheet), `Tidwell32/comfyui-sprite-generator`
     (pose-transfer route).
3. **No single model reliably generates flicker-free, palette-locked multi-frame
   sheets from text.** The working recipe is: one approved anchor sprite →
   animate each action separately (Wan 2.2 for cycles, Qwen-Edit pose transfer
   for designed attacks) → shared palette + grid snap → manual key-frame /
   alignment finish.

## Recommended pipeline for KAGAMI (hobby / non-commercial, Mac)

This machine is Apple Silicon, so pick by what runs locally:

1. **Anchor / new stand poses**: RD Flow 64 (MLX port or ComfyUI nodes; 64×64
   native pixel art, non-commercial weights okay here) or hosted Retro
   Diffusion / PixelLab for 128–256 px characters. Lock a palette per character.
2. **Cycles** (idle / run / hover): Wan 2.2 I2V + `Wan2-2-pixel-animate` via
   ComfyUI or `mlx-video` (or rent a 24 GB GPU / use a cloud ComfyUI), then
   `proper-pixel-art` shared-palette snap → align feet → export strip.
3. **Attacks / specials** (frame-perfect contact + follow-through): pose-transfer
   with Qwen-Image-Edit-2511 + DWPose skeletons, or author key poses by hand
   from the anchor and let pixel snap/cleanup do the rest.
4. **VFX**: keep engine side (pixel strips from CC0 packs like Sengoku work
   well) — generated VFX frames are harder to control than code-driven strips.
5. **Integration**: `apps/kagami/js/art/sengoku-manifest.js` +
   `scripts/kagami-vendor-sengoku.mjs` already take any strip with
   `{cell, cell_h, frames, fps, loop, body_x, foot_y}`; drop new strips in the
   same shape and `sheetrig.js` plays them. Keep cell size/feet anchor identical
   within an animation set.

### Prompt starter (RD Flow 64 / FLUX.2 klein + pixel LoRA)

> 64×64 pixel art sprite, full-body anime shrine maiden with long dark hair,
> white kosode and vermilion hakama, holding a paper gohei, idle stance,
> side-three-quarter view facing right, clean 1 px dark plum outline, 5-tone
> cel shading, limited 16-colour palette, transparent background, game asset,
> no text, no ground shadow.

For Wan 2.2 pixel animation: use the clean anchor on a solid key-colour
background (not white/green if the character has white/green), one action per
clip (`attack slash`, `dash`, `hurt`), 16–32 frames, camera locked.

## Licensing watch-outs (for this non-commercial project)

- **RD Flow 64** — weights non-commercial; outputs usable; don't train on outputs.
- **FLUX.2 klein 4B / Qwen-Image-Edit-2511 / Wan 2.2 / Z-Image Turbo** — Apache 2.0.
- **Qwen-Image 2.1** — research-only; avoid.
- **Krea 2 / FLUX 3 Klein / FLUX.2 klein 9B / FLUX.1 dev** — community /
  revenue-cap / non-commercial licenses.
- **PixelLab / Retro Diffusion hosted** — commercial tools; fine for hobby;
  check their output terms if the project ever ships.
- **`proper-pixel-art`, `unfake`, PixelOE, BiRefNet, Pixelorama** — open source
  (MIT/Apache) tools.

## Sources

- "Open-Source 2D Pixel Art & Game Asset Generation: State of the Art (December
  2026)" — JoeyHammoth/stable-diff-game-asset-generator research doc.
- Hugging Face model cards: `Retro-Diffusion/rd-flow-64`,
  `styly-agents/Wan2-2-pixel-animate`, `Teluv/Wan_Video_Attack_Sprite_Animation`,
  `Alex995647/loras-wan-2.2`, `Limbicnation/pixel-art-lora`,
  `prithivMLmods/Qwen-Image-2512-Pixel-Art-LoRA`, `nerijs/pixel-art-xl`.
- GitHub: `cueqzapper/pixel-video-sprites`, `zenith4eva/sprite-studio`,
  `themessie/comfy-sprite-lab`, `Tidwell32/comfyui-sprite-generator`,
  `KennethJAllen/proper-pixel-art`, `Wan-Video/Wan2.2`.
- Hosted: pixellab.ai, retrodiffusion.ai.
