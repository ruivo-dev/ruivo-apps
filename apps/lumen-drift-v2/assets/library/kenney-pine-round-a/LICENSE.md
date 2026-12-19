# kenney-pine-round-a — license note

- **Asset:** Pine Round A (from Kenney *Nature Kit* 2.1)
- **Author:** Kenney (www.kenney.nl)
- **Source:** https://kenney.nl/assets/nature-kit
- **Original archive:** `assets/originals/kenney_nature-kit.zip`
  (sha256 `fa7974a0d342bfe6…`, 10,537,521 bytes)
- **Original entry:** `Models/GLTF format/tree_pineRoundA.glb`

## License: CC0 1.0 Universal (Public Domain Dedication)

- License text: https://creativecommons.org/publicdomain/zero/1.0/
- Proof fetched 2026-12-18 from https://kenney.nl/assets/nature-kit:
  page title/metadata reads **"3D Nature Kit CC0 License"** (330 assets,
  released April 29, 2020).
- Bundled proof inside the original archive, `License.txt`:
  > Nature Kit (2.1) — Created/distributed by Kenney (www.kenney.nl)
  > License: (Creative Commons Zero, CC0)
  > http://creativecommons.org/publicdomain/zero/1.0/
  > This content is free to use in personal, educational and commercial
  > projects.

## Modifications

`scripts/clean-assets.py` bakes node transforms, normalises height to 7.0 u
with pivot grounded at y=0, renames materials and generates LOD1/LOD2 by
vertex clustering. Original material factors are kept (no textures).
