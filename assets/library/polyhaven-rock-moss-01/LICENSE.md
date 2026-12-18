# polyhaven-rock-moss-01 — license note

- **Asset:** Rock Moss Set 01 (single `rock01` stone extracted from the 1k set)
- **Author:** Kless Gyzen — Poly Haven
- **Source:** https://polyhaven.com/a/rock_moss_set_01
- **Metadata API:** https://api.polyhaven.com/info/rock_moss_set_01
  (full six-rock set polycount 63,127; extracted `rock01` LOD0 = 11,000)
- **Original archive:** `assets/originals/polyhaven-rock_moss_set_01-1k.zip`
  (sha256 `d19ac9fcd171565d…`, 1,369,199 bytes)

## License: CC0 1.0 Universal (Public Domain Dedication)

- License text: https://creativecommons.org/publicdomain/zero/1.0/
- Proof fetched 2026-12-18 from https://polyhaven.com/license:
  > "Our assets are all licensed as CC0, which is effectively Public Domain
  > even in jurisdictions that do not support the Public Domain."
- The asset page https://polyhaven.com/a/rock_moss_set_01 also carries the
  CC0 tag (fetched 2026-12-18, 200 OK).

## Modifications

`scripts/clean-assets.py` filters nodes to `rock01`, bakes transforms,
normalises height to 1.8 u with pivot grounded at y=0, keeps only the
1024×1024 diffuse texture (`textures/rock_moss_set_01-diff-1k.jpg`), drops
normal/roughness maps, and generates LOD1/LOD2 by UV-aware vertex clustering.
