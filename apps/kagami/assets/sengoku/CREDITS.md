# Sengoku Pixel Pack — vendored assets

Source: **Sengoku Pixel Pack — 41 Characters, 8 Warlords, 120 Weapons** by
**willYEE** — <https://willyee.itch.io/sengoku-pixel-pack>.

License: **CC0 1.0 Universal** (public domain dedication; see `LICENSE.txt`
copied verbatim from the pack). Commercial use, modification and shipping are
permitted; no credit is required (credited here anyway).

## Provenance / AI disclosure (from the pack README)

> Every image in this pack was generated with Google Gemini from written text
> prompts, then cut, cleaned, aligned and assembled with scripts and by hand.
> No existing artwork was used as an input, reference or img2img source. Each
> character pose was edited from one generated base image of that character;
> hurt flashes, death fades and small position shifts were done in code.

The pack is AI-assisted source art that was then manually/script cleaned and
aligned. It is vendored here as the project's actor and FX sheet source. If a
strictly non-AI human-made replacement is required, the intended fallback is
the CC0 *Ninja Adventure Asset Pack* (Pixel-boy & AAA) — smaller 16 px chibi
sprites, see the evaluation notes in `docs/kagami/redesign-9.0.md`.

## What is vendored (subset only)

- `characters/` — 86 PNG strips (via `scripts/kagami-vendor-sengoku.mjs`):
  - Hina → `jp_hero_miko_*` (idle, walk, attack, cast, block, dash, hurt,
    death, fall, jump)
  - Kiku (hub) → `jp_mob_kitsune_v_silver_*`
  - Sumi → `jp_mob_kamaitachi_*`
  - Chochin → `jp_mob_chochin_*` (elite: `_v_purple`)
  - Kasa → `jp_mob_kasaobake_*`
  - Koi (now **Kitsune**) → `jp_mob_kitsune_*` (elite: `_v_silver`)
  - Oni → `jp_mob_oni_*` (elite: `_v_blue`)
  - Nekomata → `jp_mob_bakeneko_*`
  - Tengu → `jp_mob_tengu_*`
  - Bell Widow → `jp_mob_jorogumo_*` (drawn at 2× = boss scale)
  - Ink Crane → **Ink Tengu** `jp_boss_daitengu_*`
  - Mirror Thief → `jp_boss_tamamo_human_*` (phase 1) / `jp_boss_tamamo_*`
    (phase 2 nine-tailed fox)
- `fx/` — 22 white→grey 256 px strips used by `js/art/sheetfx.js`
  (iai_slash, spin_slash, cross_slash, petal_storm, ward_barrier,
  chain_bind, raikiri, kitsunebi, ink_splatter, drum_wave, afterimage_dash,
  smoke_escape, seal_circle, sickle_wind, shuriken_scatter, tidal_wave,
  crow_swarm, flame_wall, tatsumaki, paper_cranes, quake, arrow_rain).
- `ui/` — 12 skill icons + 13 item icons (32 px) used on boon cards, HUD
  slots and shop rows (`js/art/sengoku-ui.js`).
- `portraits/` — 55 NPC dialogue portraits (128 px, multiple expressions)
  for peddler / event / dialogue frames.

## Runtime modifications

- `js/sheetrig.js` anchors sprites on the bottom opaque pixel centroid,
  flips to face left/right, maps game clips onto the pack's animation strips,
  caches white hit-flash silhouettes, hue-shifts elite mobs without a pack
  colourway, and palette-swaps Hina's vermilion/gold to indigo/jade for her
  ink form (`F`).
- `js/art/sheetfx.js` tints the white/grey FX strips per game colour id at
  runtime, anchors/rotates/scales them, and masks a stray opaque black bar
  present in `jp_petal_storm.png` frames 5–11 before tinting.

Regenerate the vendored subset from a local pack download with:

```sh
node scripts/kagami-vendor-sengoku.mjs /path/to/Sengoku_Pixel_Pack
```
Exception: `characters/custom_miko_attack.png`, `characters/custom_sumi_attack.png`,
`characters/custom_neko_attack.png` and `characters/custom_oni_attack.png` are NOT
pack material — they are locally generated RD Flow 64 strips (rounds 12/12b). See
`../rdflow/CREDITS.md` for seeds/provenance.

