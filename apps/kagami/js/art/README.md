# KAGAMI art modules (WS-3)

Code-native, palette-indexed pixel art. No binary assets ship; every pixel is
authored data in these modules and compiled to cached canvases at boot.
Master palette and direction: `docs/kagami/art-direction.md`.

## Modules

| file | what it owns | key exports |
|---|---|---|
| `palette.js` | the 32 master colours, ramps, reflection light, Bayer dither | `PALETTE`, `RAMPS`, `ramp()`, `shade()`, `reflectName()`, `bayer()` |
| `kit.js` | row-level authoring helpers and the build-time char painter | `stamp()`, `mirror()`, `outline()`, `rim()`, `dither()`, `Paint` |
| `sprite.js` | rows + legend -> cached canvases, drawing, state tables | `compileSprite()`, `drawSprite()`, `SPRITES`, `registerSprite()` |
| `font.js` | 5x7 pixel font and the 9 px brush title face | `drawText()`, `wrapText()`, `drawBrushText()` |
| `tiles.js` | Vermilion Shrine ground, walls, props, contact shadows | `TILES`, `PROPS`, `tileArt()`, `TILE_LEGEND` |
| `hina.js` | Hina's 24x32 sprite set (4 directions, 9 states) and 48x48 portrait | `HINA`, `HINA_PORTRAIT` |
| `bestiary.js` | Chochin, Kasa, Sumi-nezumi, Ink Crane (96x80), reflection variants | `BESTIARY`, `BESTIARY_REFLECTIONS` |
| `vfx.js` | pooled pixel effects, 3 flashes/second cap, Mirror Bloom strip | `vfx.spawn/update/draw`, `drawBloomCutin()` |
| `title.js` | parallax plates (0.25x / 0.5x / 1.2x), title lockup, reflection | `TITLE.draw()`, `TITLE.plates()`, `drawTitleLockup()` |
| `ui.js` | lacquer panels, HP/Luster, talisman slots, seals, dialogue, boss bar | `panel()`, `sakuraHp()`, `lusterCrescent()`, `dialogueBox()`, ... |

## Authoring format

A sprite spec is string rows plus a legend into the master palette:

```js
compileSprite({
  w: 24, h: 32, anchor: [12, 31],
  legend: { k: 'ink1', V: 'verm1', S: 'skin1' },
  frames: [['.....kk.....', '....kVVk....', /* one string per row */]],
  fps: 10,
  states: { idle: { frames: [0, 1, 2, 3], loop: true } },
});
```

- `.` and space are transparent; every other char must be in the legend.
- `anchor` is the feet point by default. `drawSprite(ctx, sprite, frame, x, y)`
  draws with that point at integer `(x, y)`; `flip` mirrors around it and
  `scale` is an integer only.
- Frames are composed from authored parts with `stamp()`; a single selective
  outline and the moon rim are applied on the composited silhouette, never per
  part (`hina.js` is the reference implementation).
- Reflection variants never redraw: they reuse the rows with
  `reflectLegend()` / `REFLECTION_MAP`.

## Integration notes

- `drawSprite` expects a Canvas 2D context. The WS-1 renderer can wrap it:
  `drawSprite(this.ctx, sprite, frame, screen.x, screen.y, { flip })`.
- `vfx.draw(target)` accepts either a context or a renderer exposing `.ctx`.
  Spawn positions are world pixels; the caller applies the camera transform.
- `TITLE.draw(ctx, { time, cam, reflection })` renders one 480x270 frame.
  Plates are baked on first draw, then only blitted.
- `ui` functions draw in 480x270 screen space and expect integer coordinates.
- Tile props are anchored at their feet; walls are 32x32 (a 32x16 footprint
  plus a 16 px face, two 8 px steps) and cliffs are 32x32 (footprint plus a
  16 px face), a backwards-compatible extension of the tile contract. The
  renderer's tileset entry for a wall declares `height: 2`.
- Hub-life props (`sakura_tree`, `fox_spirit`, `shrine_keeper`) and the
  foreground `frond` are ordinary props in `PROPS`; the integration maps the
  hub's NPC data onto them.

## Verification

- `node --check` every file (ES module).
- `apps/kagami/dev/art-lab.html` is the standalone harness: palette, sprite
  compiler at 1x/2x/4x, tile gallery, Hina player, bestiary viewer, VFX player,
  title preview at 1x/3x, UI gallery.
- `window.__lab.step(n)` advances a deterministic clock; `__lab.showcase(name,
  n)` freezes one VFX at a chosen frame; `__lab.vfxStats()` reports the pool and
  flash budget.
