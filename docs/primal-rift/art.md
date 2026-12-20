# PRIMAL RIFT — Character Art

Owner files: `apps/primal-rift/js/art.js` (all procedural character drawing)
and this document. Game data stays in `heroes.js`, `enemies.js` and
`elements.js`; `art.js` only reads it.

The art is fully procedural pixel art: no sprites, no image decoding, no build
step. Characters are composed from whole-pixel rectangles, lines, circles and
diamonds on the 640×360 art grid.

---

## 1. The pixel-grid contract

- **One grid.** The game renders to a 640×360 canvas scaled ×3 to 1920×1080
  with nearest-neighbour. Every character pixel is one art pixel; nothing is
  drawn at a half-pixel.
- **Whole-pixel rects only.** All drawing goes through the exported helpers
  (`pxRect`, `pxLine`, `pxCircle`, `pxRing`, `pxEllipse`, `pxDiamond`,
  `shadow`), which round positions and sizes. A width that rounds to 0
  disappears; choose integer widths.
- **Axis-aligned.** There are no rotated bitmaps. "Rotation" is only ever a
  sample along an angle using `pxLine` (weapons, limbs, wake).
- **Anchor.** `(x, y)` is the character's body centre.
  - Player: shadow at `y + 7`; feet at `y + 6`; head between `y − 13` and
    `y − 16` depending on hero.
  - Enemy: shadow at `e.y + r + 2`; body proportions scale from `e.r`.
- **Draw order.** Player: shadow → dash after-images → body → weapon → hurt
  flash. Enemy: shadow → hit halo → body → telegraph → stagger stars → HP/poise
  bar. Always restore `globalAlpha` to 1 before returning.
- **Compositing.** The world pass draws characters sorted by `y`; the light
  map and emissive layers sit on top, the HUD last. Art must read on the dark
  arena background *and* survive the light map, so keep silhouettes high
  contrast.

## 2. Palette

### Shared inks

| Name | Hex | Use |
|---|---|---|
| `INK` | `#141018` | outline, boots, deepest shadow |
| `SKIN` | `#e8cfae` | face, hands |
| `SKIN_D` | `#b98d6b` | jaw/neck shadow |
| `STEEL` | `#dfe6f2` | blade, bright metal |
| `STEEL_D` | `#6b7488` | grip, dull metal |
| `BONE` | `#d8c8a0` | bow limbs, arrow shafts, trim |

### Hero identity (`HERO_LOOK`)

Cloth is the hero's identity and never changes with the element. The equipped
element is an **accent** (`el.color / dark / light / glow`), so a boon that
infuses a different element cannot collapse the three silhouettes into one
recoloured blob.

| Hero | cloth | dark | light | trim | eye | stance |
|---|---|---|---|---|---|---|
| Ember | `#7a2f1e` | `#3d1710` | `#b85a34` | `#f2c05a` | `#ffd9a0` | 4 |
| Tide | `#1f6272` | `#0d303a` | `#3f9cac` | `#a8ece4` | `#c8fff8` | 5 |
| Gale | `#3f7a63` | `#1c3b30` | `#74c29c` | `#d8fff0` | `#e8fff8` | 3 |

`stance` is half the shoulder/hip width; it drives the shadow and hurt ring.

### Element accents (`ELEMENTS` in `elements.js`)

| Element | color | dark | light | glow |
|---|---|---|---|---|
| Fire | `#ff7a3c` | `#8e2f18` | `#ffd9a0` | `#ff5a1f` |
| Water | `#3aa0ff` | `#163e6e` | `#a8dcff` | `#2f8cff` |
| Earth | `#b98a4a` | `#573d20` | `#e8c48c` | `#d19a4e` |
| Wind | `#6fe8c0` | `#1d5e4c` | `#c8fff0` | `#4fe0b0` |
| Lightning | `#ffe66d` | `#6e5a12` | `#fffbe0` | `#ffd633` |
| Void | `#c07aff` | `#3f1d63` | `#ecc8ff` | `#a64dff` |

### Enemies (`ENEMY_LOOK`)

| Type | body | dark | light | eye |
|---|---|---|---|---|
| imp | `#c8452f` | `#6e1d17` | `#ff9a5e` | `#ffd24a` |
| brute | `#8a5a3c` | `#432a1c` | `#d29a6a` | `#ffb03a` |
| wisp | `#3f7f9e` | `#1d3a4a` | `#8fe0ff` | `#d8fbff` |
| shade | `#5a4470` | `#2a1c38` | `#b38ad8` | `#ff7ad8` |
| fallback | `#6a6070` | `#332c3a` | `#9a90a8` | `#ffd24a` |

The fallback (`RIFT_LOOK`) is deliberate: an unknown enemy type must never
borrow the imp's red and read as an imp.

## 3. Silhouette rules

Read the shape at 1×, in one colour, before any detail:

```
EMBER    ▲        TIDE     ◇≈        GALE     ╱
        ╱█╲              ╱███╲               ╱█╲
        ███              █████              ███  )) cape
       █████             █████             █████
```

- **Different top, different width, different appendage.** Height alone does
  not distinguish characters.
- **Ember** is a compact aggressive triangle: pointed hood leaning forward,
  flickering flame plume, short wide legs, clear sword held across the body.
- **Tide** is broad and horizontal: wide stance, hip fins, a triangular crest
  fin swept back off the helm, long trident readable along the facing.
- **Gale** is slim and asymmetric: streaming hair, a trailing cape opposite the
  facing, a visible quiver, and a bow arc bulging forward.
- **Imp** is a small horned brawler with forward claws. **Brute** is a wide slab
  with a tiny sunken head, massive pauldrons and a club. **Wisp** is legless:
  orb, halo, trailing motes. **Shade** is tall and thin with a void face and
  tattered tail.
- **Value before hue.** Each enemy has a different dominant value as well as a
  different colour, so the roster still reads without colour.
- **Flip details, not the sprite.** Horizontal facing only mirrors asymmetric
  details (hood sweep, crest, cape, quiver, claw side); the body stays centred.
- **Telegraphs are shared.** The wind-up ring and direction tick are drawn by
  `drawEnemy` for every type, never per enemy. Stagger stars and the HP/poise
  bar are shared too.

## 4. Fields read

`drawPlayer(ctx, p, time)`:

| Field | Use |
|---|---|
| `x, y` | body centre |
| `moving` | walk cycle / bob |
| `dirAngle` | facing, weapon line, bow arc |
| `element` | accent palette lookup |
| `wtype` | weapon family: `blade` / `spear` / `bow` |
| `heroId` | body silhouette (`ember` / `tide` / `gale`) |
| `tier` | weapon glow and extra detail (1–3) |
| `atk { t, dur, angle, chain }` | swing pose, wake, chain finisher |
| `iframes` | blink alpha |
| `trail [{ x, y, life, max }]` | dash after-images |
| `hurtT` | hurt ring/flash |

`drawEnemy(ctx, e, time)`:

| Field | Use |
|---|---|
| `type` | silhouette + palette |
| `x, y, r` | centre and scale |
| `seed` | per-enemy animation phase |
| `st, t` | state (`wind`, `stagger`, …) |
| `atk.wind` (and `atk.ang`) | telegraph timing and direction tick |
| `hitT` | hit halo |
| `hp, maxHp` | HP bar |
| `poise, maxPoise` | poise bar |
| `face` | horizontal detail flip (optional) |

Missing optional fields must not throw: `atk` may be null, `e.atk.wind` may be
absent, a type may be unknown. The boss draws itself in `boss.js` and never
reaches `drawEnemy`.

## 5. Adding a new hero look

1. Add an entry to `HERO_LOOK` (cloth ramp, trim, eye, stance).
2. Write `drawXBody(ctx, x, y, el, L, time, p, step, face)` next to the other
   body functions. Keep it inside roughly `x ± stance` and `y − 15 … y + 7`.
3. Dispatch it in `drawPlayer` (or extend `heroKey` if the hero has no
   `heroId` yet).
4. Reuse the existing weapon draw functions if the family matches; otherwise
   add a branch beside `drawBlade` / `drawTrident` / `drawBow` and keep the same
   rest pose, swing pose, wake and `tierSpark` conventions.
5. Check idle, moving, every chain hit, tiers 1–3, both facings, iframes and
   hurt. Then update the tables here.

## 6. Adding a new enemy look

1. Add an entry to `ENEMY_LOOK` with four tones (body, dark, light, eye).
2. Write `drawX(ctx, x, y, r, L, time, seed, face)` that scales from `r` and
   stays centred on `x, y`. Give it a unique top shape and outline width.
3. Dispatch it in `drawEnemy`; leave the fallback branch untouched.
4. Do **not** duplicate the telegraph, stagger stars or HP bar — they are
   shared by every type.
5. Check `chase`, `wind` (with and without `atk`), `stagger`, damaged HP and
   poise, small and large `r`. Update the table here.

## 7. Weapon tiers

`tierSpark(ctx, tx, ty, el, tier, time)` at the weapon tip:

- **Tier 1** — nothing; the base weapon.
- **Tier 2** — a 1 px glow dot, a soft 1 px colour halo, and a chest gem on the
  body.
- **Tier 3** — a pulsing 2 px ring plus a white core, and a brighter chest trim.

Keep tier effects at the tip (or one body pixel) so they read as a reward
without breaking the silhouette.

## 8. Cheapness budget

- Never call `getImageData` / `putImageData`, `ctx.filter`, `drawImage` or
  offscreen canvases per frame. Everything is vector-ish rect fills.
- No unbounded loops. The largest per-character loops are a ring of radius ≤ 8,
  a 4-stamp slash wake and a 7-stamp bow limb.
- A character is a few hundred `fillRect`s worst case; the whole roster fits
  comfortably in the 60 Hz budget.
- Reuse the helpers instead of hand-rolling rounding; a single unrounded
  `fillRect` is a blurry pixel at ×3.
