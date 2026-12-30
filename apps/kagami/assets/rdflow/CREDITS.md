# RD Flow 64 art (KAGAMI 9.0)

These 64×64 pixel-art images were generated locally on this Mac (M1, 16 GB,
MPS) with **RD Flow 64** by Retro Diffusion:
<https://huggingface.co/Retro-Diffusion/rd-flow-64> ·
<https://github.com/Retro-Diffusion/rd-flow-64>.

- Model code: MIT. **Weights: RD Flow 64 Model License — non-commercial**
  (this project is a non-commercial hobby project). **Outputs are ours**
  (the license allows any use of generated images) and were not used to train
  a model.
- Selected outputs (prompts + seeds in `scripts/kagami-rdflow-art.py` and
  `scripts/kagami-rdflow-art-events.py`):
  - `patron_kiku.png` — seed 13 (Kiku, patron of bloom)
  - `patron_mirror.png` — seed 33 (Mirror, patron of reflection)
  - `patron_widow.png` — seed 53 (Widow, patron of bells)
  - `hina_keyart.png` — seed 74 (Hina title / ending key art, katana stance)
  - `event_lantern_fox.png` — seed 103, `event_moon_forge.png` — seed 112,
    `event_mirror_bargain.png` — seed 121 (bespoke event illustrations,
    candidates from seeds 101..104 / 111..114 / 121..124)
- Runtime: `apps/kagami/js/art/rdflow-art.js` (drawn nearest-neighbour at 2–4×).
- Round 12 custom Hina attack strip (windup / thrust / sweep / guard poses,
  locally generated, assembled into `../sengoku/characters/custom_miko_attack.png`):
  seeds windup 211-214 (picked 212), thrust 231-234 (picked 233), sweep
  251-254 (picked 252 + 254). NOTE: that one file in the sengoku folder is NOT
  part of the CC0 pack — it is this RD Flow output (non-commercial weights,
  outputs ours). Everything else in `../sengoku/` remains CC0 pack material.
- Round 12b denser strips (same provenance): Hina v2 8-frame strip reuses
  round-12 candidates plus hina_crouch seed 271 (picked 271). Yokai attack
  strips `custom_sumi_attack.png` / `custom_neko_attack.png` /
  `custom_oni_attack.png` (crouch/rear/strike/recover): sumi seeds
  281/291/301/311 picked 282/293/303/314; neko 321/331/341/351 picked
  323/333/342/352; oni 361/371/381/391 picked 362/372/382/393.
- Round 12c strips (8 frames each: crouch x2, rear x2, strike x2, recover x2;
  primary+runner-up candidates per pose): chochin seeds 401/411/421/431,
  kitsune 441/451/461/471, kasa 481/491/501/511, tengu 521/531/541/551,
  widow 561/571/581/591, crane 601/611/621/631, thief-human 641/651/661/671,
  thief-fox 681/691/701/711; Hina run cycle seeds 721/731/741/751 (8 frames
  alternating leg phases). Files: `custom_{cho,koi,kasa,tengu,widow,crane,
  thiefh,thieff}_attack.png`, `custom_miko_run.png` in `../sengoku/characters/`.
  Sumi/nekomata/oni strips rebuilt to 8 frames from round-12b candidates.
- Round 13c cleanup pass: all custom strips post-processed in place
  (speckle/hole cleanup, shared-palette quantization, outline pass).
  Pixelorama 1.2.5 (local install, headless CLI verified) is the intended
  tool for further hand cleanup; no .pxo projects are checked in yet.
- Round 13d: yokai/boss strips extended 8->12 frames using the remaining
  candidates from the same batches (3 per pose); Hina run extended to 12
  frames likewise. Cleanup pass (13c) re-applied after assembly.

