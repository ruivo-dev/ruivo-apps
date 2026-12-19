# Lumen Drift CC0 asset library

Status: LD-050 · 2026-12-18 · branch `ws33-flora`

Curated, cleaned CC0 assets for open-world v2. Every original archive lives
untouched in `assets/originals/`; `scripts/clean-assets.py` produces the
normalised LOD0/LOD1/LOD2 glTF sets in `assets/library/<id>/`; and
`node scripts/validate-assets.mjs` verifies every import against the
machine-readable manifest at the bottom of this file.

## Rules

- **CC0 1.0 only.** Every asset has a `LICENSE.md` next to its files with the
  source URL, author, license page, fetched proof date and modifications.
- **Originals budget:** total zipped downloads in `assets/originals/` must stay
  under **15 MB** (currently **12,342,669 bytes ≈ 12.3 MB** for 3 archives).
- **Library budget:** cleaned output total under **3 MB** (currently
  **1,381,563 bytes ≈ 1.32 MiB** across 4 assets, including license notes).
- **Geometry budget:** three LOD levels (`LOD0.gltf`, `LOD1.gltf`,
  `LOD2.gltf`, each with a sibling `.bin`), triangles strictly decreasing
  LOD0 ≥ LOD1 ≥ LOD2, inside the per-asset triangle cap declared below.
- **Texture budget:** at most one 1024×1024 (or smaller) diffuse JPEG per
  asset; normal/roughness maps are dropped.
- **Pivot/scale:** grounded at y=0, centred on x/z, normalised target height.
- **Determinism:** regenerate with `python3 scripts/clean-assets.py`; validate
  with `node scripts/validate-assets.mjs`.

## Shipped assets

| ID | Source | Author | License | Height | LOD0 tris | LOD1 tris | LOD2 tris | Texture | Bytes |
|---|---|---|---:|---:|---:|---:|---|---:|
| `kenney-pine-round-a` | [Kenney Nature Kit 2.1](https://kenney.nl/assets/nature-kit) | Kenney | CC0 1.0 | 7.0 u | 204 | 146 | 42 | none (2 colour-factor materials) | 20,615 |
| `kenney-rock-large-a` | [Kenney Nature Kit 2.1](https://kenney.nl/assets/nature-kit) | Kenney | CC0 1.0 | 1.6 u | 80 | 78 | 46 | none (2 colour-factor materials) | 14,195 |
| `polyhaven-fern-02` | [Poly Haven Fern 02](https://polyhaven.com/a/fern_02) | Rob Tuytel, Rico Cilliers | CC0 1.0 | 1.1 u | 6,232 | 3,676 | 1,416 | 1024² diffuse JPEG (alpha mask) | 706,801 |
| `polyhaven-rock-moss-01` | [Poly Haven Rock Moss Set 01](https://polyhaven.com/a/rock_moss_set_01) | Kless Gyzen | CC0 1.0 | 1.8 u | 11,000 | 3,826 | 816 | 1024² diffuse JPEG | 639,952 |

### Originals (untouched downloads)

| Archive | Source | Bytes | SHA-256 (first 16) |
|---|---|---:|---|
| `kenney_nature-kit.zip` | https://kenney.nl/assets/nature-kit | 10,537,521 | `fa7974a0d342bfe6` |
| `polyhaven-fern_02-1k.zip` | https://polyhaven.com/a/fern_02 | 435,949 | `745b2a89b4a3c019` |
| `polyhaven-rock_moss_set_01-1k.zip` | https://polyhaven.com/a/rock_moss_set_01 | 1,369,199 | `d19ac9fcd171565d` |
| **Total originals** | | **12,342,669** | |

### License proof

License pages fetched 2026-12-18 (HTTP 200):

- https://kenney.nl/assets/nature-kit — page metadata: "3D Nature Kit CC0
  License"; archive `License.txt` states
  `License: (Creative Commons Zero, CC0) http://creativecommons.org/publicdomain/zero/1.0/`.
- https://polyhaven.com/license — "Our assets are all licensed as CC0, which
  is effectively Public Domain even in jurisdictions that do not support the
  Public Domain."
- Asset pages https://polyhaven.com/a/fern_02 and
  https://polyhaven.com/a/rock_moss_set_01 confirm the same CC0 tag; metadata
  via https://api.polyhaven.com/info/fern_02 and
  https://api.polyhaven.com/info/rock_moss_set_01.

## Machine-readable manifest

The validator (`scripts/validate-assets.mjs`) parses the JSON block below.
Keep it in sync with the table and files when adding an asset.

```json
{
  "version": 1,
  "updated": "2026-12-18",
  "budgets": {
    "maxOriginalsBytes": 15728640,
    "maxLibraryBytes": 3145728,
    "maxTextureDimension": 1024,
    "minLODCount": 3
  },
  "originalArchives": [
    {
      "file": "kenney_nature-kit.zip",
      "sourceUrl": "https://kenney.nl/assets/nature-kit",
      "license": "CC0-1.0",
      "bytes": 10537521,
      "sha256": "fa7974a0d342bfe6"
    },
    {
      "file": "polyhaven-fern_02-1k.zip",
      "sourceUrl": "https://polyhaven.com/a/fern_02",
      "license": "CC0-1.0",
      "bytes": 435949,
      "sha256": "745b2a89b4a3c019"
    },
    {
      "file": "polyhaven-rock_moss_set_01-1k.zip",
      "sourceUrl": "https://polyhaven.com/a/rock_moss_set_01",
      "license": "CC0-1.0",
      "bytes": 1369199,
      "sha256": "d19ac9fcd171565d"
    }
  ],
  "assets": [
    {
      "id": "kenney-pine-round-a",
      "name": "Pine Round A",
      "sourceUrl": "https://kenney.nl/assets/nature-kit",
      "license": "CC0-1.0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
      "licenseProofUrl": "https://kenney.nl/assets/nature-kit",
      "licenseProofFetched": "2026-12-18",
      "licenseNote": "LICENSE.md",
      "author": "Kenney",
      "originalZip": "kenney_nature-kit.zip",
      "originalEntry": "Models/GLTF format/tree_pineRoundA.glb",
      "targetHeight": 7.0,
      "lods": ["LOD0.gltf", "LOD1.gltf", "LOD2.gltf"],
      "lodTris": { "LOD0": 204, "LOD1": 146, "LOD2": 42 },
      "lodTrisBudget": { "LOD0": 350, "LOD1": 250, "LOD2": 120 },
      "textures": [],
      "files": {
        "LOD0.gltf": 1881, "LOD0.bin": 7440,
        "LOD1.gltf": 1901, "LOD1.bin": 4728,
        "LOD2.gltf": 1896, "LOD2.bin": 1560,
        "LICENSE.md": 1209
      }
    },
    {
      "id": "kenney-rock-large-a",
      "name": "Rock Large A",
      "sourceUrl": "https://kenney.nl/assets/nature-kit",
      "license": "CC0-1.0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
      "licenseProofUrl": "https://kenney.nl/assets/nature-kit",
      "licenseProofFetched": "2026-12-18",
      "licenseNote": "LICENSE.md",
      "author": "Kenney",
      "originalZip": "kenney_nature-kit.zip",
      "originalEntry": "Models/GLTF format/rock_largeA.glb",
      "targetHeight": 1.6,
      "lods": ["LOD0.gltf", "LOD1.gltf", "LOD2.gltf"],
      "lodTris": { "LOD0": 80, "LOD1": 78, "LOD2": 46 },
      "lodTrisBudget": { "LOD0": 200, "LOD1": 200, "LOD2": 120 },
      "textures": [],
      "files": {
        "LOD0.gltf": 1835, "LOD0.bin": 2976,
        "LOD1.gltf": 1864, "LOD1.bin": 2904,
        "LOD2.gltf": 1863, "LOD2.bin": 1752,
        "LICENSE.md": 1001
      }
    },
    {
      "id": "polyhaven-fern-02",
      "name": "Fern 02",
      "sourceUrl": "https://polyhaven.com/a/fern_02",
      "license": "CC0-1.0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
      "licenseProofUrl": "https://polyhaven.com/license",
      "licenseProofFetched": "2026-12-18",
      "licenseNote": "LICENSE.md",
      "author": "Rob Tuytel, Rico Cilliers (Poly Haven)",
      "originalZip": "polyhaven-fern_02-1k.zip",
      "originalEntry": "fern_02_1k.gltf",
      "targetHeight": 1.1,
      "lods": ["LOD0.gltf", "LOD1.gltf", "LOD2.gltf"],
      "lodTris": { "LOD0": 6232, "LOD1": 3676, "LOD2": 1416 },
      "lodTrisBudget": { "LOD0": 8000, "LOD1": 5000, "LOD2": 2500 },
      "textures": ["textures/fern_02-diff-1k.jpg"],
      "files": {
        "LOD0.gltf": 3803, "LOD0.bin": 207904,
        "LOD1.gltf": 3810, "LOD1.bin": 121552,
        "LOD2.gltf": 3790, "LOD2.bin": 48928,
        "textures/fern_02-diff-1k.jpg": 315705,
        "LICENSE.md": 1309
      }
    },
    {
      "id": "polyhaven-rock-moss-01",
      "name": "Rock Moss Set 01 — rock01",
      "sourceUrl": "https://polyhaven.com/a/rock_moss_set_01",
      "license": "CC0-1.0",
      "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
      "licenseProofUrl": "https://polyhaven.com/license",
      "licenseProofFetched": "2026-12-18",
      "licenseNote": "LICENSE.md",
      "author": "Kless Gyzen (Poly Haven)",
      "originalZip": "polyhaven-rock_moss_set_01-1k.zip",
      "originalEntry": "rock_moss_set_01_1k.gltf (node rock01)",
      "targetHeight": 1.8,
      "lods": ["LOD0.gltf", "LOD1.gltf", "LOD2.gltf"],
      "lodTris": { "LOD0": 11000, "LOD1": 3826, "LOD2": 816 },
      "lodTrisBudget": { "LOD0": 13000, "LOD1": 6000, "LOD2": 2000 },
      "textures": ["textures/rock_moss_set_01-diff-1k.jpg"],
      "files": {
        "LOD0.gltf": 1367, "LOD0.bin": 326496,
        "LOD1.gltf": 1381, "LOD1.bin": 113944,
        "LOD2.gltf": 1370, "LOD2.bin": 26048,
        "textures/rock_moss_set_01-diff-1k.jpg": 168099,
        "LICENSE.md": 1247
      }
    }
  ]
}
```
