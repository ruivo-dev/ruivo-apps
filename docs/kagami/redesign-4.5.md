# KAGAMI 4.5 — Night Parade

*Brings the rest of the cast up to the same generated anime cutout style as
Hina: all five yokai, both bosses and Kiku's dialogue portrait. Gameplay
timings, hitboxes, telegraphs, saves and controls are unchanged.*

## Cast cutouts (`apps/kagami/assets/`)

All sources were generated with Bing Image Creator (MAI-Image-2.6-Flash),
four candidates per prompt, candidate 0 kept. Prompts use the same 1990s dark
fantasy anime / crisp cel-shading / heavy ink lineart / rim light wording as
the hero set, on a plain chroma-green background where cut out.

- **Yokai** — idle + strike poses each:
  - `mon-sumi-{idle,strike}.png` — Ink Rat (96×64, ax 48, ay 56, 30 px tall)
  - `mon-chochin-{idle,strike}.png` — Lantern Imp (104×104, ax 52, ay 96, 48 px)
  - `mon-kasa-{idle,strike}.png` — Umbrella Yokai (128×120, ax 64, ay 112, 72 px)
  - `mon-koi-{idle,strike}.png` — Koi Spirit (160×96, ax 80, ay 86, 42 px)
  - `mon-oni-{idle,strike}.png` — Oni Brute (200×152, ax 100, ay 146, 110 px)
- **Bosses**:
  - `boss-widow-{idle,strike,slam}.png` — Bell Widow (256×216, ax 128, ay 208, 158 px)
  - `boss-crane-{fly,dive}.png` — Ink Crane (288×208, ax 144, ay 200, 130 px)
- **Kiku** — `kiku-portrait.png`, 64×64 pixelised dialogue portrait replacing
  the procedural Pen fox face; same Pen-drawn fallback remains when missing.

## Cutout pipeline

Each image goes through `monster_process.py` / `hero_process.py` equivalents:
per-image corner-sampled chroma key + green-dominance mask, top-right badge
blanked with the sampled screen colour, despill (`g ≤ max(r,b)+6`), shared
per-character scale from the idle pose, feet/centre anchor, 1 px navy outline,
64-colour median-cut quantisation. Boss rage sets are palette clones of the
calm cutouts (`recolorBossFrame` in `boss-art.js`): Bell Widow shifts indigo →
oxblood and gold → ember; Ink Crane shifts paper-white → dark steel and red/gold
→ jade, preserving silhouette and timing.

## Animation strips

`enemies-art.js` and `boss-art.js` now expose `registerYokaiPose(kind, role,
img)` / `registerBossPose(group, role, img)` and build the existing strip keys
from the cutouts with anchored transforms; `buildYokaiFrames()` /
`buildBossFrames()` fall back to the old Pen generators per character when
assets are absent (`?noart`).

- Yokai: idle 4, windup 5 (escalating fill/grow → strike pose), strike 3
  (contact, carry, recover); plus per-kind chase/run/swim/step and kasa `open`.
- Bell Widow: idle 5, windup 5 (idle → raised mallet → strike pose), strike 3
  (slam → carry → settle); rage clone reuses all strips.
- Ink Crane: fly 5 (wing-beat squash/tilt loop), dive 4 (dive → sweep → carry →
  fly); rage clone reuses all strips.
- Loaded in `main.js` before the loop starts; `?noart` restores the complete
  procedural cast.

## Verification

- `scripts/kagami-qa.mjs` → **37/37 checks, 0 console errors** (new assertion:
  every generated yokai/boss strip loads at its expected canvas size; hero
  and animation contracts unchanged).
- `?noart` fallback smoke-tested; built `dist/` smoke-tested; live build
  checked on Pages.
- Fresh stills in `qa-shots/` for all arenas, bosses and action shots; portal
  card refreshed; CHANGELOG 4.5.0, architecture note, backlog KG-062.
