# kenney-rock-large-a — license note

- **Asset:** Rock Large A (from Kenney *Nature Kit* 2.1)
- **Author:** Kenney (www.kenney.nl)
- **Source:** https://kenney.nl/assets/nature-kit
- **Original archive:** `assets/originals/kenney_nature-kit.zip`
  (sha256 `fa7974a0d342bfe6…`, 10,537,521 bytes)
- **Original entry:** `Models/GLTF format/rock_largeA.glb`

## License: CC0 1.0 Universal (Public Domain Dedication)

- License text: https://creativecommons.org/publicdomain/zero/1.0/
- Proof fetched 2026-12-18 from https://kenney.nl/assets/nature-kit:
  page metadata reads **"3D Nature Kit CC0 License"**.
- Bundled proof inside the original archive, `License.txt`:
  > License: (Creative Commons Zero, CC0)
  > http://creativecommons.org/publicdomain/zero/1.0/

## Modifications

`scripts/clean-assets.py` normalises height to 1.6 u, grounds the pivot,
keeps the two original colour-factor materials, and generates LOD1/LOD2 by
vertex clustering (no textures — the source is vertex-untextured).
