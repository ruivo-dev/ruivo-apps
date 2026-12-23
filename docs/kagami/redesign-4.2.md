# KAGAMI 4.2 — Redrawn

*The art pass that actually changes the look. 4.1 changed animation and added
props; 4.2 redraws the hero, the title screen and the three courts so the game
no longer reads like the 4.0 build at a glance. Same scope, same flow, same
save key (`kagami_v4_save`).*

Image generation was retried for this pass and is still blocked (the image
API bills from an empty OpenCode balance and OpenCode Go has no image model),
so everything remains hand-authored with the deterministic vector-pixel
rasteriser and 1 px ink outlines.

## Hero redraw (`js/hina.js`)

- New proportions and shading: five-tone silver hair with a sweeping forked
  ponytail, layered fringe locks, side strands, ahoge and a lacquer hairpin;
  larger three-tone face with double-highlight irises, lashes, brows, blush
  and an ear.
- Outfit: dark inner robe with cream crossed collars, crimson haori with
  lit/shaded panels, gold hem, lined bell sleeves with a sakura crest, wide
  pleated indigo hakama with highlighted folds, white tabi + zori with red
  straps, obi with a gold knot and cord loops, and twin ribbon tails streaming
  behind the head.
- Weapons: a longer curved katana with diamond-wrapped grip, open gold tsuba,
  two-tone bevel + white edge and hamon glint; the Ink form gets a dark indigo
  coat with jade lining and a rebuilt chain-whip with alternating links,
  shedding ink droplets and a glowing jade sickle hook.
- New palettes for Sakura, Ink and the Mirror Thief (porcelain mask, rose
  eyes, violet glass blade, painted tear line). Moonlit rim pass brightened.
- Title and ending now play the six-frame idle strip instead of a static
  sprite.

## Title key art (`js/art.js` + `js/render.js`)

- Completely recomposed: midnight-to-violet sky with a warm horizon glow, a
  bigger cracked moon with amber halo rings and drifting shards, a five-storey
  pagoda silhouette, cloud sea, reworked shrine roofs, floating sky lanterns,
  and a grand vermilion torii with shimenawa rope, shide papers and glowing
  paper lanterns.
- Foreground: a new sweeping crossbeam with grain, gold banding and a curled
  end, a carved stone fox guardian with vermilion bib beneath the torii, two
  lush four-tone sakura boughs framing the corners, dense petal drift.
- New logo panel treatment (cut corner, gold rule, vermilion shadow, hanko
  seal), restyled menu selection plate and footer `v4.2 · A PROPER FIGHT`.

## Arena redraws (`js/art.js`)

- **Shrine**: festival lantern strings with warm halos across the courtyard,
  drifting sky lanterns and a new foreground sakura bough.
- **Bamboo**: larger jade moon with a layered corona, lantern strings strung
  between the stalks, and glowing firefly motes in the mist.
- **Sanctum**: the moon-mirror is now set inside a stained-glass rose window
  (gold frame, twenty jewel petals, spokes and soft radiating light rays) with
  hanging crystal votive chains at both shoulders.

## Evidence

- `node scripts/kagami-qa.mjs` → 29/29, 0 console errors.
- Fresh review stills in `qa-shots/kagami4-*.png` (title, arenas, bosses,
  action shots). Portal card `portal/shots/kagami.webp` refreshed from the
  new title art.
- Docs: this file, architecture note, CHANGELOG 4.2.0, backlog KG-058.
