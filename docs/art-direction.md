# Lumen Drift art direction

Status: LD-032 · 2026-12-17 · branch `ws20-art`

One page of rules every asset follows. The look is **Gouache Drift**: soft
painted shading, warm tinted ink at the edges, a dusty storybook palette, and
bioluminescence that comes from small points of light rather than glowing
plastic. A new asset is on-style when a flat black fill of it still reads as
*that* thing, and its colours could sit on the same sheet of painted paper as
the rest of the valley.

See also: [asset pipeline evaluation](asset-pipeline.md) ·
[redesign plan](lumen-drift-redesign.md) · live playground
`apps/lumen-drift/preview/`.

## 1. Shape language

Everything in the world is built from three painted primitives:

| Primitive | What it is | Used for |
|---|---|---|
| **Parasol** | a dome/umbrella with a scalloped, drooping rim and a visible underside | canopies, mushroom caps, pavilion roofs, shrine crowns |
| **Lantern** | a teardrop or ovoid that swells then pinches at the tip | glow bulbs, bells, beacon lights, jelly bells |
| **Blade** | a tapered ribbon with a raised centre ridge, bending along its length | leaves, reeds, fronds, wings, fins |

Composition rules:

1. **One gesture.** Every asset has a single readable spine (trunk, stem,
   tendril) that curves. Straight cylinders are scaffolding, never the
   silhouette.
2. **One dominant mass.** The largest shape owns 60-80% of the silhouette;
   secondary masses are at most a third of it.
3. **A window.** Leave negative space between mass and spine so the outline
   reads as a shape, not a blob.
4. **Taper everything.** Wide where it carries weight (canopy edge, paw, bell
   mouth), thin where it attaches.

## 2. Silhouette rules

- **Read at 64 px.** Squint or fill the asset black: if you cannot tell it from
  a different species, it is not done.
- **Never repeat a silhouette at two scales.** The hero, mid and ambient tiers
  of one family must differ in proportion, not only in size.
- **Asymmetry is life.** Rotate and lean every mass a few degrees; only ships
  and built structures are allowed to be mirror-symmetric.
- **Scallops over smooth circles.** A rim is a series of painted arcs, not a
  perfect disc.
- **One silhouette accent per asset**: a hanging bell, a knee root, a notch.
  More than one and it becomes noise.
- **Silhouette budget per screen**: one hero mass, a handful of mids, a field
  of ambient. If everything is a hero, nothing is.

## 3. Scale hierarchy

| Tier | Height | Frequency | Detail budget | Glow | Ink |
|---|---|---|---|---|---|
| **Hero** | 6-12 u (flora), 5-16 u (structures) | 1 per 60-120 m of valley | 900-1,500 tris | 3-5 anchors | warm rim + painted contour |
| **Mid** | 1.5-4 u | clusters of 2-3 | 150-350 tris | 1 anchor | warm rim only |
| **Ambient** | 0.3-1.2 u | ground cover, many | < 50 tris | none | none |

The ship is the only "hero" the camera follows; world heroes stay sparse so
they feel like landmarks. A hero asset must be recognisable from its tier
alone, before its colour.

## 4. Region palettes

Four regions drift along the valley (`world.js` `REGION_IDS`). One shared
palette is tinted per region (multipliers in `REGION_TINTS`), so assets never
carry their own region colours.

| Region | Lead hue | Canopy base | Shadow | Sun rim | Glow accent | Ink |
|---|---|---|---|---|---|---|
| Mossy Valley | sage | `#86a06b` | `#4c5a3c` | `#e8e2b0` | `#a6ecd4` | `#4a332b` |
| Crystal Highlands | mauve | `#9a86a8` | `#5a4a62` | `#f2dce0` | `#e69298` | `#43303f` |
| Autumn Grove | ochre | `#b0805c` | `#6a4a32` | `#ffe0b0` | `#f0b7a2` | `#4a332b` |
| Luminous Wetlands | teal | `#7fa08e` | `#3f5a52` | `#d8f0e0` | `#9fe8e0` | `#33403c` |

Season palettes (`app.js` `PALETTES`) shift the whole valley every few lights:
Sage Morning, Honey Afternoon, Rose Dusk, Mist Teal. A region palette must
still look right under all four, so keep saturation moderate and let the
multiplier do the work.

## 5. Material and shading

- **Three values, no more**: warm shadow, local colour, cream light. The
  gouache shader supplies the two-band toon split; vertex colours supply the
  paint.
- **Warm shadows, never black.** The shade tint is `0.68 0.60 0.58`; ink is
  `#4a332b`. A shadow that reads grey-blue is wrong.
- **One ink.** Contours are thin, warm and only at grazing angles (rim ink) or
  on hero silhouettes. No black comic outlines in this style.
- **No specular, no metal, no textures.** Vertex colour on low-poly geometry
  only; paper grain comes from the shader's dither, not from image maps.
- **Light is a point, not a material.** Emissive things are small additive
  halo sprites driven by the shared glow cloud; a whole plant never glows.
- **Paint the form**: dark at the base and underside, mid through the body,
  cream on the sunward rim. Gradients follow the spine, not world Y alone.

## 6. Do / don't

| Do | Don't |
|---|---|
| A parasol canopy with a sealed rolled rim and a painted underside (`heroes.js`) | Stacked flat leaf discs with no edge (`flora.js` broadleaf canopy) |
| One warm lantern bell as the accent | A glowing bulb on every plant, at every scale |
| An S-curve trunk with knee roots | A straight cylinder with a cone on top |
| Three painted value bands | A smooth gradient all the way to white |
| Reuse the shared region tint | A new palette per asset |
| Sparse heroes: 5 in a 400 m stretch | Every cell filled with the same plant |
| Scalloped rims, leaning masses | Perfect circles, mirror symmetry |

## 7. Before / after

The same camera, same world seed, same bridge; only the hero family changed.
Heroes are `heroes.js` (parasol tree, sapling, tuft) merged into the flora
registry.

Hero close-up - the old wispy glade vs the parasol lantern tree:

![before](art/hero-before.jpg)
![after](art/hero-after.jpg)

Wide valley - scale hierarchy in context:

![before](art/valley-before.jpg)
![after](art/valley-after.jpg)

## 8. New-asset checklist

1. Pick a tier and stay inside its triangle/glow budget.
2. Build from parasol / lantern / blade; one gesture, one dominant mass.
3. Fill it black: does it read at 64 px?
4. Paint three values, warm shadow, cream rim.
5. Let the region tint colour it; do not bake a region palette.
6. Check it next to its neighbours: is the silhouette different?
7. Measure draw calls and triangles before/after (see
   [asset-pipeline.md](asset-pipeline.md) §5).
