# polyhaven-fern-02 — license note

- **Asset:** Fern 02 (1k glTF variant)
- **Author:** Rob Tuytel (scanning), Rico Cilliers (modeling) — Poly Haven
- **Source:** https://polyhaven.com/a/fern_02
- **Metadata API:** https://api.polyhaven.com/info/fern_02
  (polycount 6232 for the LOD0 export, matching our LOD0)
- **Original archive:** `assets/originals/polyhaven-fern_02-1k.zip`
  (sha256 `745b2a89b4a3c019…`, 435,949 bytes)

## License: CC0 1.0 Universal (Public Domain Dedication)

- License text: https://creativecommons.org/publicdomain/zero/1.0/
- Proof fetched 2026-12-18 from https://polyhaven.com/license:
  > "All assets (HDRIs, textures and 3D models) on this site are the
  > original work of Poly Haven staff, or artists who willingly and directly
  > donate/sell their work to Poly Haven. Our assets are all licensed as
  > CC0, which is effectively Public Domain…"
- The asset page https://polyhaven.com/a/fern_02 also carries the CC0 tag
  (fetched 2026-12-18, 200 OK).

## Modifications

`scripts/clean-assets.py` bakes transforms, normalises height to 1.1 u with
pivot grounded at y=0, keeps only the 1024×1024 diffuse texture
(`textures/fern_02-diff-1k.jpg`, alpha-masked double-sided material), drops
normal/roughness maps, and generates LOD1/LOD2 by UV-aware vertex clustering.
