> **Superseded by 4.0.** The shipped palette, viewpoint and painted-arena art direction are documented in `redesign-4.0.md`; this document is historical.

# KAGAMI art direction

*A pixel-art bible for a moonlit anime isometric ARPG.*

---

## 1. Camera, grid, resolution

- **Internal resolution: 480 × 270.** Integer scaling only (2× = 960×540,
  3× = 1440×810, 4× = 1920×1080). No fractional scaling, ever.
- **Projection: 2:1 isometric.** Tile footprint **32 × 16 px**. Wall height in
  8 px steps. A screen is roughly 15 × 17 tiles, which keeps characters large
  enough to have faces.
- **Sprites: 24 × 32 px** for Hina and human-scale yokai, anchored at the feet
  (bottom-centre). Bosses 48 × 48 to 96 × 80.
- **Pixel grid is sacred.** Everything snaps to whole pixels. Camera can only
  move by integer pixels. No sub-pixel sprite positions, no rotation, no
  smooth scaling of art.

## 2. Master palette (32 colours)

Hue-shift, never grey-shift: shadows lean plum/indigo, highlights lean gold/moon.

| ramp | colours |
|---|---|
| Ink | `#0b0a12` `#1b1526` `#2b1f3d` |
| Plum | `#3d2a55` `#5a3f77` |
| Vermilion | `#7a1f2b` `#b8332f` `#e8503a` `#ff8a5c` |
| Sakura | `#c96f8a` `#f4a7b9` `#ffd3dd` |
| Moon | `#4a5670` `#8fa3c8` `#c9d8ee` `#f2f7ff` |
| Gold | `#6b4a1f` `#a8752e` `#f2c14e` `#ffe6a1` |
| Jade / foxfire | `#24564d` `#3f8f7a` `#7fd6b2` `#c5ffe3` |
| Indigo | `#141d3d` `#1d2a5a` `#33478f` |
| Skin | `#a8654e` `#d99a76` `#f0c6a8` |
| Water | `#2a4f6e` `#4f8fb0` |

Per-region ramps may tint, but the master 32 stay the source of truth. Never
introduce a colour outside the palette without adding it here first.

## 3. Lighting

- **Key light: the moon, upper-left.** Rim highlight on the upper-left edge in
  Moon 2–3, 1 px.
- **Fill: lanterns, lower-right.** Warm vermilion/gold bounce on lower-right
  edges.
- **Shadow: Plum 0–2**, never pure black.
- Reflection layer: swap key and fill. Key becomes foxfire (Jade 2), shadows
  become Indigo 0–1. This is the entire visual difference between worlds:
  same art, different light.

## 4. Line and shading

- **Selective outlines.** Silhouette in Ink 1. Interior separation lines use a
  darker shade of the local ramp (hue-shifted), never pure black.
- **Three-tone ramps minimum, four for heroes.** Base, shadow, highlight, and
  an optional rim.
- **No pillow shading.** Decide a light direction and commit.
- **Dithering only for atmosphere**: fog, cloud sea, water caustics, light
  shafts. Never dither a character or a UI panel.
- **Clusters, not noise.** A readable sprite has 3–5 big shapes. Detail lives
  on the silhouette edge and the face.

## 5. Animation

- Character animation: **10 fps**, hand-keyed, 6–10 frames per state.
- VFX: **12 fps**, 3–6 frame bursts.
- Ambient props: **6 fps** (lantern sway, bamboo, banners).
- Every state: anticipation → action → follow-through. No state starts on its
  strongest pose.
- Cloth, hair and tails lag by one frame. Eyes blink on a 2-frame close every
  ~4 seconds.
- Squash and stretch is allowed on the body, never on the pixel grid.

## 6. Characters

- Head-to-body ratio ~1:2.5. Anime chibi proportions, but with real facial
  structure: 2 px eye highlights, a nose line, a mouth that changes with the
  emotion.
- Hina: dark plum hair with a moon-silver streak, vermilion haori, white
  under-robe, mirror on her hip. Silhouette reads at 24 px wide.
- Kiku: floating fox, jade foxfire tails, gold earrings, smug 3 px eyes.
- Enemies are built from one strong geometric idea each: lantern, umbrella,
  ink blot, crane.

## 7. Environment

- Ground tiles are layered: base → decal (grass, cracks, petals) → edge trim →
  contact shadow.
- Props cast a 2:1 ellipse shadow under the moon light, 1 px hard edge, no blur.
- Ambient particle budget per room: petals, motes, lantern drift, foxfire.
  Particles are gameplay-neutral and can be turned off (accessibility).
- Parallax at the room edge: far moon/cloud plate (0.25×), mid shrine
  silhouette (0.5×), near bamboo/foreground fronds (1.2×) with 1 px sway.

## 8. VFX language

- **Additive core + coloured halo.** White 1–2 px core, then two dithered rings
  of the element colour. No soft blur.
- Slash arcs are crescent-shaped, 3 frames, with a 1-frame white flash.
- Parry spark: 8-ray star + a 2-frame ring, gold and moon silver.
- Mirror flip: the screen splits into shards for 4 frames, the palette
  crossfades over 6, and a ring of mirror fragments expands from Hina.
- Impact frames: 2 frames, inverted two-tone (ink/paper), with tapered speed
  lines. Maximum three flashes per second (photosensitivity).
- Ultimate cut-in: 6-frame anime portrait strip with brush kanji, then the
  bloom.

## 9. UI

- **Lacquer panels**: Ink 1 at 85%, 1 px Gold 1 border, corner ornaments in
  Gold 2, inner 1 px Moon 0.
- **HP: sakura petals** that fall away when lost. **Luster: a crescent** that
  fills from tip to tip. **Talismans**: three paper slips bottom-right.
- **Type**: 5 × 7 pixel font, 1 px spacing, Moon 3 on Ink. Titles can use a
  hand-cut 9 px brush face.
- **Portraits**: 48 × 48, moon-round frame, 2-frame blink, 3 expressions
  minimum.
- Menus are vertical lists with a vermilion seal cursor. No rounded cards. No
  glassmorphism. No emoji.

## 10. Anti-slop rules

1. No purple-on-white SaaS gradients, no generic glass cards, no soft rounded
   rectangles.
2. One art direction, not a collage of five references.
3. No detail that does not survive at 1× scale.
4. No anti-aliasing, no blur, no non-integer scaling.
5. Every colour comes from the palette.
6. If a prop or UI element could belong to any other game, redesign it around
   the moon/vermilion/ink idea.

## 11. Pipeline

All art is authored as **code-native pixel data** (palette-indexed rows in JS
modules) so it lives in git, diffs cleanly, and needs no binary assets:

```js
// art/sprites/hina.js
export const hina_idle = {
  w: 24, h: 32, anchor: [12, 31],
  palette: ['transparent', 'ink1', 'plum0', ...],
  frames: [
    ['....1111....', '...122221...', ...],
  ],
};
```

A sprite compiler turns rows into cached offscreen canvases at boot. Concept
sketches and key art may be generated as images for reference, but shipped
pixels are hand-authored data.

## 12. Concept prompts (for later key art)

- "Isometric shrine courtyard at night, giant moon, vermilion torii, sakura
  petals, anime pixel art, 16-bit JRPG, limited palette, dramatic rim light"
- "Anime magical girl with a cracked hand mirror, moonlit indigo and
  vermilion, pixel art portrait, expressive eyes"
- "Paper crane made of calligraphy ink, boss concept, isometric, dark
  background, gold accents"

---

## 13. Borrowed craft: pixel-taste (MIT)

Source: https://github.com/StarKnightt/pixel-taste (MIT, StarKnightt).
Written for cozy platformer worlds; these laws transfer to KAGAMI, adapted
to an isometric night-shrine ARPG.

- **Mood first.** Night is deep navy, not grey and not dusk. Lamps, lit
  windows and lanterns are the brightest things (OKLab L 0.8-0.95); unlit
  walls and ground sit at L 0.25-0.45, leaning blue-violet with chroma >= 0.05.
  At least 5-15 % of the frame is lit by practicals.
- **No black, no grey.** The darkest ink is a deep hue. Ramps rotate >= 12
  degrees of hue from light to dark. Outlines are the palette's ink, never
  #000.
- **The hero owns a colour.** Hina's key colour is far from every world
  colour; under 3 % of the pixels around her come within 10 OKLab units of
  it, and her edge contrast is >= 12 everywhere she stands.
- **Distance is desaturation toward the sky.** Nearer layers are darker or
  more saturated, the far row is cooler and darker with gaps, the foreground
  is the darkest thing on screen.
- **Light multiplies, never adds.** Re-light the finished painting with
  shaped light (pool, cone, wedge), stepped through Bayer levels. Halos are
  small (r <= 20) with a dark saturated fringe when the light is across the
  wheel from its sky. Draw the hero after every light pass. No full-screen
  flash.
- **Dither is craft in a narrow band.** Ordered 4x4 Bayer only, over the
  middle ~31 % of a transition. Under 8 % of a frame may be 1 px checker.
- **Life everywhere.** 3+ kinds of creature or person that react, weather or
  motes in three depths, ambient events every 4-9 s, smoke where it is warm
  and ripples where it is wet.
- **The subject is the first frame.** The thing the game is about is on
  screen, lit and readable from the start: the shrine, the moon, Hina.
  The payoff is a change to it, not its first appearance.
- **Banned tells**: mixels, sub-pixel jitter, blurry scaling, pillow shading,
  banding, noise dither, screen-door checker, black/grey, glow on top,
  jaggies, outlines on far layers, rotated sprites, stamped repeats, even
  texture rhythm, empty sky, grey slabs, floating props, blobs for foliage,
  a still painting.
- **Does not transfer**: its 320x180 platformer feel numbers, the open-sky
  ratio, the jump budget and the cozy subject matter. Keep KAGAMI's iso
  grid, combat numbers and anime-gothic tone.

---

## 14. KAGAMI 3.0 note: Moonlit Lacquer

The 3.0 makeover (`docs/kagami/redesign-3.0.md` §3) supersedes the 32-colour set
in §2 with the 30-colour **Moonlit Lacquer** palette in
`apps/kagami/js/art/palette.js` (2.0 names remain as aliases, so old callers
keep working). Arenas are painted per room by `apps/kagami/js/art/arena.js`
through the unchanged `drawRoomArt(r, room, layer, time)` entry point: far
plate, one landmark, a calm court with a single moon sheen, dark edges, warm
lantern pools, a foreground frame, ambient life, and a re-lit reflection plate.
Characters are outlined and rim-lit, VFX carry a white core over a coloured
body, and the HUD is corner-only and wordless. The detailed contracts live in
redesign-3.0 §3.1 (palette), §3.2 (arenas), §3.3 (characters), §3.4 (VFX),
§3.5 (title) and §3.6 (HUD).
