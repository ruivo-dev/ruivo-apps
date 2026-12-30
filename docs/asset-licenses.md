# CC0 asset ledger — Blood Summit Rush

Status: curated CC0-only asset round + Blender normalisation sources · 2026-12-30

Companion to [art-direction.md](art-direction.md), [asset-pipeline.md](asset-pipeline.md) and the machine-readable ledger [tools/cc0/manifest.json](../tools/cc0/manifest.json).

Scope: this round sources a small, curated set of genuinely **CC0 1.0 Universal** 3D models and surface textures for the Blender normalisation pipeline. No game code, render JS, tests, or existing assets were edited. Raw downloads live under `tools/cc0/raw/` and are git-ignored; fetch them with `python3 tools/cc0/fetch.py` and verify with `python3 tools/cc0/verify.py`.

## Licence confirmation

- **Poly Haven** — every asset is published under **CC0 1.0 Universal**. Verified 2026-12-30 on the licence page <https://polyhaven.com/license>: *"Our assets are all licensed as [CC0](https://creativecommons.org/publicdomain/zero/1.0/), which is effectively Public Domain even in jurisdictions that do not support the Public Domain."* Asset-level metadata (name, authors, description, category, polygon count) was read from `https://api.polyhaven.com/info/{id}` and file URLs from `https://api.polyhaven.com/files/{id}`.
- **ambientCG** — materials are published under the **Creative Commons CC0 1.0 Universal License**. Verified 2026-12-30 on <https://ambientcg.com/license>: *"Creative Commons CC0 1.0 Universal License"* / *"licensed under the Creative Commons CC0 1.0 Universal License."* Download URL <https://ambientcg.com/get?file=Ice003_1K-JPG.zip> resolved (HTTP 200, `application/zip`, 5,037,978 bytes) and the archive was downloaded and extracted.
- **No Sketchfab and no Unity Asset Store assets** are used (see the note at the end).

## Summary

- **14 assets** (10 Poly Haven glTF 1k models, 4 1K texture sets: 3 Poly Haven + 1 ambientCG).
- **70 files**, **42,248,342 bytes (40.29 MiB)** on disk, every file SHA-256 verified.
- **Raw polygon counts:** 213,706 total advertised Poly Haven polygons; **180,286 measured glTF triangles** (the actual meshes in the downloaded 1k glTFs).
- Model variant: **glTF 1k** (`.gltf` + `.bin` + 1k diffuse, normal-GL and ARM textures). Surface variant: **1K JPG** diffuse + normal-GL + roughness; ambientCG **1K-JPG** zip including extracted maps.

## Asset ledger

| Asset | Source / variant | Author(s) from metadata | Licence | Category | Raw polys (metadata) | glTF tris (measured) | Files | Bytes | Asset SHA-256 (tree digest) |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| `rock_07` | Poly Haven glTF 1k | Jenelle van Heerden (All) | CC0 1.0 Universal | rock / weathered boulder | 27830 | 14844 | 5 | 2,184,088 | `6d3b3d4aabd9a9cf2fd74e8f62cba515c8566e4479438689ddaae0462904e1ae` |
| `rock_09` | Poly Haven glTF 1k | Jenelle van Heerden (All) | CC0 1.0 Universal | rock / weathered boulder | 23280 | 12416 | 5 | 1,964,421 | `b332eea9bd9f019f21c3da5a0e123a27f97d121332ac79325aea73577ecca479` |
| `rock_face_01` | Poly Haven glTF 1k | Dario Barresi (All) | CC0 1.0 Universal | rock / cliff face | 20174 | 20174 | 5 | 3,049,988 | `094d0947e0b1549900b6564030c53ef62cf18b2453d2d38c3c48196e4b78f46e` |
| `rock_face_02` | Poly Haven glTF 1k | Dario Barresi (All); Rico Cilliers (processing) | CC0 1.0 Universal | rock / cliff face | 29566 | 29566 | 5 | 3,528,386 | `d823073b500a5b56983a199316a2e91177c695e8b8903e8d13703c0de9ba093c` |
| `moon_rock_02` | Poly Haven glTF 1k | Rico Cilliers (Photography); Greg Zaal (Photography); Jenelle van Heerden (Processing) | CC0 1.0 Universal | rock / angular scree | 6194 | 3304 | 5 | 1,517,574 | `716ab924f315e3209bfa2ca684f6bb77a324e2540ade6cb45edb5c817fde2fc8` |
| `moon_rock_04` | Poly Haven glTF 1k | Greg Zaal (Photography); Rico Cilliers (Photography); Jenelle van Heerden (Processing) | CC0 1.0 Universal | rock / angular scree | 14316 | 7636 | 5 | 1,532,282 | `51c500857c235fe2b8cd81e113374a0e8c37c709f9b91d75ec54752c1fd683b3` |
| `tree_stump_01` | Poly Haven glTF 1k | Rob Tuytel (All) | CC0 1.0 Universal | forest / ground detail | 41046 | 41046 | 5 | 3,939,674 | `cf2ed6328b6fb4e6d70da87932dbd6d32aa45476077da9e255404e4667b9db17` |
| `dry_branches_medium_01` | Poly Haven glTF 1k | Rico Cilliers (All) | CC0 1.0 Universal | forest / ground detail | 16803 | 16803 | 5 | 3,251,642 | `8c86698b4b99a874813462f430d3471e5da98faeac39ccd785643fa9a56a89bf` |
| `street_lamp_01` | Poly Haven glTF 1k | Josh Dean (All) | CC0 1.0 Universal | city / street prop | 30610 | 30610 | 5 | 2,166,163 | `adb8da13511b0b919e5c9a90aae40f809502d65b9ab5e8498d0fa4dc41c88302` |
| `stone_fire_pit` | Poly Haven glTF 1k | Sebastian Platen (All) | CC0 1.0 Universal | structure / alpine prop | 3887 | 3887 | 5 | 2,535,945 | `3064178694b4ff13188631bd0c13ad8a8088fa2f3921c29b97581680b1fb7393` |
| `snow_02` | Poly Haven 1K JPG (diffuse, normal GL, roughness) | Rob Tuytel (All) | CC0 1.0 Universal | texture / snow (powdery) | 0 | 0 | 3 | 1,553,444 | `3ddbe96095b2e46e699207a014575e2f2814e0ebd6ac4b6213c5904c243e59ff` |
| `snow_03` | Poly Haven 1K JPG (diffuse, normal GL, roughness) | Rob Tuytel (All) | CC0 1.0 Universal | texture / snow (trampled) | 0 | 0 | 3 | 2,237,891 | `7b077aca8fc7539df16c1c71fd45262a23fac9757cc30aace3f542405a0920d2` |
| `rock_face_03` | Poly Haven 1K JPG (diffuse, normal GL, roughness) | Dario Barresi (Photography); Rico Cilliers (Processing) | CC0 1.0 Universal | texture / rock face | 0 | 0 | 3 | 2,712,774 | `39ff41ab7dd55d6125246c324b6a0a902b74f100c48dacaa0033bba19237d3a2` |
| `Ice003` | ambientCG 1K-JPG zip (extracted alongside) | ambientCG (Struffel Productions) (All) | CC0 1.0 Universal | texture / ice | 0 | 0 | 11 | 10,074,070 | `961a8236b23c09f305174ca15216da47c4289a09493cad73e9bc69734b21edf8` |

`Asset SHA-256 (tree digest)` = SHA-256 of the sorted lines `<file sha256>  <path without raw/>\n` for the asset's files (same value as `sha256` in `manifest.json`; per-file hashes are below and in the manifest).

Poly Haven's advertised `polycount` differs from the measured glTF triangle count on four assets (`rock_07`, `rock_09`, `moon_rock_02`, `moon_rock_04`): the metadata count is larger than the triangulated mesh in the 1k glTF. Both numbers are recorded; for Blender budgets use the measured **glTF tris**.

## Target use in game

| Asset | Source URL | Target use |
| --- | --- | --- |
| `rock_07` | <https://polyhaven.com/a/rock_07> | Alpine terrain hero boulders and ridge-edge rocks (Redhorn / Gale Pass); weathered granite surface reference for Blender normalisation. |
| `rock_09` | <https://polyhaven.com/a/rock_09> | Terrain rock scatter and chute boulders; alternate rust-brown boulder for alpine and canyon maps. |
| `rock_face_01` | <https://polyhaven.com/a/rock_face_01> | Redhorn cliff strata and landmark walls; layered sedimentary normal detail for terrain material normalisation. |
| `rock_face_02` | <https://polyhaven.com/a/rock_face_02> | Mossy alpine cliff walls and landmark cliffs (The Peak / Hollow Giant); lichen and fissure detail reference. |
| `moon_rock_02` | <https://polyhaven.com/a/moon_rock_02> | Angular scree and mesa rocks for rugged alpine/glacier outcrops and hazard-zone dressing. |
| `moon_rock_04` | <https://polyhaven.com/a/moon_rock_04> | Larger angular rock forms for ridge silhouettes, canyon walls and Glassfall rock planters. |
| `tree_stump_01` | <https://polyhaven.com/a/tree_stump_01> | Forest-floor hero prop along the Peak and Gale Pass tree line; bark, root and moss detail reference. |
| `dry_branches_medium_01` | <https://polyhaven.com/a/dry_branches_medium_01> | Scattered deadfall branches along tree line and ridge shelves; instanced forest-floor detail. |
| `street_lamp_01` | <https://polyhaven.com/a/street_lamp_01> | Glassfall city street lamps along canyon roads and tower plazas; cast-iron fixture reference for city lighting. |
| `stone_fire_pit` | <https://polyhaven.com/a/stone_fire_pit> | Alpine camp and trailhead landmark prop (fire pit); stone-ring asset reference for Peak staging. |
| `snow_02` | <https://polyhaven.com/a/snow_02> | Alpine snow diffuse/normal/roughness reference for Peak ridge shading and Blender terrain material normalisation. |
| `snow_03` | <https://polyhaven.com/a/snow_03> | Compacted and trampled snow for track edges and transition zones; snow/rock blend reference. |
| `rock_face_03` | <https://polyhaven.com/a/rock_face_03> | Rock detail surface already referenced by the terrain shader; 1K diffuse/normal/roughness for consistent terrain material matching. |
| `Ice003` | <https://ambientcg.com/a/Ice003> | Glacier map ice material reference (Glacier Bores / Blue Bore ice faces); fills the ice PBR gap not covered by Poly Haven snow sets. |

## Provenance and per-file SHA-256

Download date for every asset: **2026-12-30**. API file URL: Poly Haven `https://api.polyhaven.com/files/{id}`; ambientCG Ice003 metadata/API query `https://ambientcg.com/api/v2/full_json?type=Material&q=Ice003&include=downloadData`.

### `rock_07` — Poly Haven · glTF 1k

- Source: <https://polyhaven.com/a/rock_07>
- API file URL: <https://api.polyhaven.com/files/rock_07>
- Authors: Jenelle van Heerden (All)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 27830 · measured glTF triangles: 14844 · vertices: 7914
- Bytes: 2,184,088 · asset tree SHA-256: `6d3b3d4aabd9a9cf2fd74e8f62cba515c8566e4479438689ddaae0462904e1ae`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/models/rock_07/rock_07.bin` | 468,936 | `e4a532a6d6cf4a08c288f501b790f32cba0528136a29959ce774c3cd39369e7e` |
| `raw/models/rock_07/rock_07_1k.gltf` | 2,979 | `efcc2dcaa133ff8ad5c865dc2135772e8f5dbc83fa38db2ee2cf25382436b6e6` |
| `raw/models/rock_07/textures/rock_07_arm_1k.jpg` | 309,735 | `1ed76e9a8542c76bdc6b7b018720ae1f52cd75d9f5ae719f613de3f5032cf4da` |
| `raw/models/rock_07/textures/rock_07_diff_1k.jpg` | 635,452 | `8ff1965aa1664cc4abcc0131c44ee2b97ab14d6e131d7a51429ff261eeb101c8` |
| `raw/models/rock_07/textures/rock_07_nor_gl_1k.jpg` | 766,986 | `57cb2210951aeb376164fce5f7c65f03e5599def04873b56cad0f173c275d78d` |

### `rock_09` — Poly Haven · glTF 1k

- Source: <https://polyhaven.com/a/rock_09>
- API file URL: <https://api.polyhaven.com/files/rock_09>
- Authors: Jenelle van Heerden (All)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 23280 · measured glTF triangles: 12416 · vertices: 6628
- Bytes: 1,964,421 · asset tree SHA-256: `b332eea9bd9f019f21c3da5a0e123a27f97d121332ac79325aea73577ecca479`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/models/rock_09/rock_09.bin` | 286,592 | `780c37d6fc11ca3a01c3763535ef883908b6007271a46bd446d2289ded820751` |
| `raw/models/rock_09/rock_09_1k.gltf` | 2,745 | `636e57eb0090889627da18edaec202ff9f65f83101b94f91b7da4d21dc080ab9` |
| `raw/models/rock_09/textures/rock_09_arm_1k.jpg` | 322,950 | `594e2cec49e6bb40bd9bab2649e37dcc261079456cf4d6f680f56770c19db5ea` |
| `raw/models/rock_09/textures/rock_09_diff_1k.jpg` | 595,103 | `afb7ae5ae82238d304aba589391ac6bc87f7cf1dbfe50980c21f762cfdd87efd` |
| `raw/models/rock_09/textures/rock_09_nor_gl_1k.jpg` | 757,031 | `2195b5c7da3a23af2a5f93dbb20f38bc069028509b106397bc8d2aee0bc55729` |

### `rock_face_01` — Poly Haven · glTF 1k

- Source: <https://polyhaven.com/a/rock_face_01>
- API file URL: <https://api.polyhaven.com/files/rock_face_01>
- Authors: Dario Barresi (All)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 20174 · measured glTF triangles: 20174 · vertices: 11106
- Bytes: 3,049,988 · asset tree SHA-256: `094d0947e0b1549900b6564030c53ef62cf18b2453d2d38c3c48196e4b78f46e`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/models/rock_face_01/rock_face_01.bin` | 476,436 | `873eac0319333e92bc96ddeedf8ebf69dc3c68ff1dfe32d8c14ddc165cdb20ac` |
| `raw/models/rock_face_01/rock_face_01_1k.gltf` | 2,793 | `96c332c01d173a2431115f3bac29be101fba341e5500e2a08e384f4edd17299e` |
| `raw/models/rock_face_01/textures/rock_face_01_arm_1k.jpg` | 693,610 | `59128c79d207a50a69a38002986135ade3b19642d26158cec141eca41578c9ca` |
| `raw/models/rock_face_01/textures/rock_face_01_diff_1k.jpg` | 853,749 | `41bd26ed2db1332b1ebb4b1326fd8af4d21f0f0eb57b8ea385033115c722cfdb` |
| `raw/models/rock_face_01/textures/rock_face_01_nor_gl_1k.jpg` | 1,023,400 | `9a9d85b9a01f4e24fc9ceec8baf96c019f552bca69591ff544c7a725e28b1d97` |

### `rock_face_02` — Poly Haven · glTF 1k

- Source: <https://polyhaven.com/a/rock_face_02>
- API file URL: <https://api.polyhaven.com/files/rock_face_02>
- Authors: Dario Barresi (All); Rico Cilliers (processing)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 29566 · measured glTF triangles: 29566 · vertices: 16396
- Bytes: 3,528,386 · asset tree SHA-256: `d823073b500a5b56983a199316a2e91177c695e8b8903e8d13703c0de9ba093c`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/models/rock_face_02/rock_face_02.bin` | 702,068 | `cfa3dea8f0f91525b5dfe93d889acacf961d20f7174aae100eae2c6e101edf31` |
| `raw/models/rock_face_02/rock_face_02_1k.gltf` | 2,794 | `ebeab82d463c89eb5f894b85807da111280a73b552d694257118f3f2d47bf760` |
| `raw/models/rock_face_02/textures/rock_face_02_arm_1k.jpg` | 820,389 | `0f3f64b9f56e3c5cecbb99e45d8fa0d4cbf025d4455439d1c5f6672a408365ee` |
| `raw/models/rock_face_02/textures/rock_face_02_diff_1k.jpg` | 920,193 | `d777f2c9b598773c2143751c34913cf5eef0ae392af31fb73c28b98afab6fb7b` |
| `raw/models/rock_face_02/textures/rock_face_02_nor_gl_1k.jpg` | 1,082,942 | `a9dc200810f5488395fdc928b5a9441c007c33047d0375d946f33dcd2ff1c853` |

### `moon_rock_02` — Poly Haven · glTF 1k

- Source: <https://polyhaven.com/a/moon_rock_02>
- API file URL: <https://api.polyhaven.com/files/moon_rock_02>
- Authors: Rico Cilliers (Photography); Greg Zaal (Photography); Jenelle van Heerden (Processing)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 6194 · measured glTF triangles: 3304 · vertices: 1847
- Bytes: 1,517,574 · asset tree SHA-256: `716ab924f315e3209bfa2ca684f6bb77a324e2540ade6cb45edb5c817fde2fc8`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/models/moon_rock_02/moon_rock_02.bin` | 78,928 | `3ba6af10eebb46347e4e0c9d3e2a836d1328525d9d47e82b798a13d9ca2b216f` |
| `raw/models/moon_rock_02/moon_rock_02_1k.gltf` | 2,782 | `fada2419ab6de440c24081bf06545f37c41c3d4f8bb57fc4d1ba45bdb35baf5d` |
| `raw/models/moon_rock_02/textures/moon_rock_02_arm_1k.jpg` | 366,382 | `4b87eaca9c57ecb145b26033cfb9fbb03191b67777458e4e699eaca823cca0e2` |
| `raw/models/moon_rock_02/textures/moon_rock_02_diff_1k.jpg` | 394,361 | `2df7bedcd0f169d76f37af52768c2a674019b6c6b812492a47c230726cff96ad` |
| `raw/models/moon_rock_02/textures/moon_rock_02_nor_gl_1k.jpg` | 675,121 | `6c7a4c51e89ee1b66b243a8341e8491bcc5a9151c30feee5b35e19742106f872` |

### `moon_rock_04` — Poly Haven · glTF 1k

- Source: <https://polyhaven.com/a/moon_rock_04>
- API file URL: <https://api.polyhaven.com/files/moon_rock_04>
- Authors: Greg Zaal (Photography); Rico Cilliers (Photography); Jenelle van Heerden (Processing)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 14316 · measured glTF triangles: 7636 · vertices: 4067
- Bytes: 1,532,282 · asset tree SHA-256: `51c500857c235fe2b8cd81e113374a0e8c37c709f9b91d75ec54752c1fd683b3`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/models/moon_rock_04/moon_rock_04.bin` | 175,960 | `561664fd5fcac47a00012f050af4e427c8357f156497189f063d67e38a64ce5e` |
| `raw/models/moon_rock_04/moon_rock_04_1k.gltf` | 2,786 | `09f7f305fd3e3711a4d52712bdb2e935cfcf669c30965827f089b57d81930d0f` |
| `raw/models/moon_rock_04/textures/moon_rock_04_arm_1k.jpg` | 361,429 | `9b0f994f4e0a8b815a6fa017a07ec4e7b4bb1dfa66fee9851a1fe11ec22f966b` |
| `raw/models/moon_rock_04/textures/moon_rock_04_diff_1k.jpg` | 325,832 | `4d94c93aa585555d7aedc579b7bdd160a38b5ee47ef96a1e6c20a9134aaee2ba` |
| `raw/models/moon_rock_04/textures/moon_rock_04_nor_gl_1k.jpg` | 666,275 | `a62082b898900550d273a9af0207ed7bf3d1fcb2e742a21361216af5e2e86bf3` |

### `tree_stump_01` — Poly Haven · glTF 1k

- Source: <https://polyhaven.com/a/tree_stump_01>
- API file URL: <https://api.polyhaven.com/files/tree_stump_01>
- Authors: Rob Tuytel (All)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 41046 · measured glTF triangles: 41046 · vertices: 22472
- Bytes: 3,939,674 · asset tree SHA-256: `cf2ed6328b6fb4e6d70da87932dbd6d32aa45476077da9e255404e4667b9db17`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/models/tree_stump_01/textures/tree_stump_01_arm_1k.jpg` | 825,646 | `d845cd6ab45288c546267d059ebe1f8a737e174330fe9375e5f99e753f2f95d8` |
| `raw/models/tree_stump_01/textures/tree_stump_01_diff_1k.jpg` | 907,451 | `781ebe420ac4d84f2e44b9e9937a596e3d5d90711d978a1392f8bf3771b5bf31` |
| `raw/models/tree_stump_01/textures/tree_stump_01_nor_gl_1k.jpg` | 1,238,404 | `425117514b0386bb6df41cb64a61a624d2596472e05777483d4021b3285e3ceb` |
| `raw/models/tree_stump_01/tree_stump_01.bin` | 965,380 | `b4d9ca70b3c908c4a638fbd6a23ed96c84055bbbf14cf44b89e31ad59fa21e0a` |
| `raw/models/tree_stump_01/tree_stump_01_1k.gltf` | 2,793 | `9c66ba87d693f35eb404acaa96e0eeff831c295b61a0a903795584cbcc3527c9` |

### `dry_branches_medium_01` — Poly Haven · glTF 1k

- Source: <https://polyhaven.com/a/dry_branches_medium_01>
- API file URL: <https://api.polyhaven.com/files/dry_branches_medium_01>
- Authors: Rico Cilliers (All)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 16803 · measured glTF triangles: 16803 · vertices: 11386
- Bytes: 3,251,642 · asset tree SHA-256: `8c86698b4b99a874813462f430d3471e5da98faeac39ccd785643fa9a56a89bf`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/models/dry_branches_medium_01/dry_branches_medium_01.bin` | 465,172 | `969da1e8cbb2d8201e7fa0fc0dac5b19ef354b32c3d8c62dd9faa7cb3833d8ca` |
| `raw/models/dry_branches_medium_01/dry_branches_medium_01_1k.gltf` | 5,844 | `23f328ded9be1e151ccd7994b303c70221551544c4857a71474c1c01a14b8a22` |
| `raw/models/dry_branches_medium_01/textures/dry_branches_medium_01_arm_1k.jpg` | 831,180 | `6d1ba6f4763d2815301a15bf62eaf68c345cecafb107e2681d12f26fbc657f5a` |
| `raw/models/dry_branches_medium_01/textures/dry_branches_medium_01_diff_1k.jpg` | 778,799 | `1fbaf810a9ca29d2faf0a179834e8dce10cf4854bafe13f63af111030b3ec660` |
| `raw/models/dry_branches_medium_01/textures/dry_branches_medium_01_nor_gl_1k.jpg` | 1,170,647 | `62f5205bfec599000bb7a430e003bbada939bc8d7976a7d3ab7709fd5893413c` |

### `street_lamp_01` — Poly Haven · glTF 1k

- Source: <https://polyhaven.com/a/street_lamp_01>
- API file URL: <https://api.polyhaven.com/files/street_lamp_01>
- Authors: Josh Dean (All)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 30610 · measured glTF triangles: 30610 · vertices: 17664
- Bytes: 2,166,163 · asset tree SHA-256: `adb8da13511b0b919e5c9a90aae40f809502d65b9ab5e8498d0fa4dc41c88302`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/models/street_lamp_01/street_lamp_01.bin` | 748,908 | `c283db9b6d95835d9e8fc1692829acadcb21a0623b2daaa7231cec1440488401` |
| `raw/models/street_lamp_01/street_lamp_01_1k.gltf` | 6,419 | `5d0358ede168b5e04547780b99d8e6d651cbe644e468e67cb505019047cbd5c8` |
| `raw/models/street_lamp_01/textures/street_lamp_01_arm_1k.jpg` | 664,324 | `4b5487a6c7ee300c3cf5449629e01c35409e5c7ac1695edb9fe69d4821853c7c` |
| `raw/models/street_lamp_01/textures/street_lamp_01_diff_1k.jpg` | 307,889 | `3e9d3471b33eb1f8075ed741c2b1932103598626d057ca12ef38005ea5fcb165` |
| `raw/models/street_lamp_01/textures/street_lamp_01_nor_gl_1k.jpg` | 438,623 | `172af0fd7ed4999e9f520b9f56e1f357a6dba87adbd7b8aa87e0a0b95840c63d` |

### `stone_fire_pit` — Poly Haven · glTF 1k

- Source: <https://polyhaven.com/a/stone_fire_pit>
- API file URL: <https://api.polyhaven.com/files/stone_fire_pit>
- Authors: Sebastian Platen (All)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 3887 · measured glTF triangles: 3887 · vertices: 2278
- Bytes: 2,535,945 · asset tree SHA-256: `3064178694b4ff13188631bd0c13ad8a8088fa2f3921c29b97581680b1fb7393`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/models/stone_fire_pit/stone_fire_pit.bin` | 96,220 | `83528a314ac1ff67a583a59640612e7f8dca803dbb581188b8226d9b661ef0d6` |
| `raw/models/stone_fire_pit/stone_fire_pit_1k.gltf` | 2,792 | `40034b326d28c06f25cf1cdb39a5ab3f3b1d1a9415d490af39621efe6c31cee6` |
| `raw/models/stone_fire_pit/textures/stone_fire_pit_arm_1k.jpg` | 681,441 | `9812f7511ccbddcb8340fd47a6fffcf3897820fad31004241639d6d2ea523e2c` |
| `raw/models/stone_fire_pit/textures/stone_fire_pit_diff_1k.jpg` | 785,670 | `3f2a2340a7dc7207d5b24deb7697c11c43bbd1963533b8f7c41644d32872d1ff` |
| `raw/models/stone_fire_pit/textures/stone_fire_pit_nor_gl_1k.jpg` | 969,822 | `6ba240fbdc1ab6dac4b06ac342e7fca9fa6064c7d4f98e75cfccad44214c533a` |

### `snow_02` — Poly Haven · 1K JPG (diffuse, normal GL, roughness)

- Source: <https://polyhaven.com/a/snow_02>
- API file URL: <https://api.polyhaven.com/files/snow_02>
- Authors: Rob Tuytel (All)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 0 · measured glTF triangles: 0 · vertices: 0
- Bytes: 1,553,444 · asset tree SHA-256: `3ddbe96095b2e46e699207a014575e2f2814e0ebd6ac4b6213c5904c243e59ff`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/textures/snow_02/snow_02_diff_1k.jpg` | 325,497 | `523a4e69c90b96d787dd69b897f29a2b3761a017024405c60aa630d1e8e9009a` |
| `raw/textures/snow_02/snow_02_nor_gl_1k.jpg` | 1,081,858 | `9495ec680616b8340e2cbecbd151bff84c690cfad4209e90cc98d2d0ba81f810` |
| `raw/textures/snow_02/snow_02_rough_1k.jpg` | 146,089 | `b6dea8039ac2a5beaed6fd41834fb55540cc76b492edd1d48ba2da2f30f1cb75` |

### `snow_03` — Poly Haven · 1K JPG (diffuse, normal GL, roughness)

- Source: <https://polyhaven.com/a/snow_03>
- API file URL: <https://api.polyhaven.com/files/snow_03>
- Authors: Rob Tuytel (All)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 0 · measured glTF triangles: 0 · vertices: 0
- Bytes: 2,237,891 · asset tree SHA-256: `7b077aca8fc7539df16c1c71fd45262a23fac9757cc30aace3f542405a0920d2`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/textures/snow_03/snow_03_diff_1k.jpg` | 574,004 | `1210d17f1395c030c33c1a2c6dc3f5e0e9edac4c4365d163fc9ebb52416cddc3` |
| `raw/textures/snow_03/snow_03_nor_gl_1k.jpg` | 1,434,358 | `f26e3f11af257e6b46920e470299f69e24949e628a4b23059305a87842e9e8be` |
| `raw/textures/snow_03/snow_03_rough_1k.jpg` | 229,529 | `9ccf8f9879d94e0239918cfebbe12611239303277118c71402723f9a195f3866` |

### `rock_face_03` — Poly Haven · 1K JPG (diffuse, normal GL, roughness)

- Source: <https://polyhaven.com/a/rock_face_03>
- API file URL: <https://api.polyhaven.com/files/rock_face_03>
- Authors: Dario Barresi (Photography); Rico Cilliers (Processing)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://polyhaven.com/license>)
- Raw polygon count (metadata): 0 · measured glTF triangles: 0 · vertices: 0
- Bytes: 2,712,774 · asset tree SHA-256: `39ff41ab7dd55d6125246c324b6a0a902b74f100c48dacaa0033bba19237d3a2`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/textures/rock_face_03/rock_face_03_diff_1k.jpg` | 927,082 | `ea48e0e47ad42c8bd312476178b1248ec66f0eb19156a26a1c222f2a40caaf2d` |
| `raw/textures/rock_face_03/rock_face_03_nor_gl_1k.jpg` | 1,146,788 | `c6423169583f31715cf0636954bad524e806848a5f2861fcea6794275f726ff0` |
| `raw/textures/rock_face_03/rock_face_03_rough_1k.jpg` | 638,904 | `9e3d9a2fd75244892e7acb6bab2eaed1279299510a7970672c0ee27ff1c19fea` |

### `Ice003` — ambientCG · 1K-JPG zip (extracted alongside)

- Source: <https://ambientcg.com/a/Ice003>
- API file URL: <https://ambientcg.com/api/v2/full_json?type=Material&q=Ice003&include=downloadData>
- Authors: ambientCG (Struffel Productions) (All)
- Licence: CC0 1.0 Universal (<https://creativecommons.org/publicdomain/zero/1.0/>; verified at <https://ambientcg.com/license>)
- Raw polygon count (metadata): 0 · measured glTF triangles: 0 · vertices: 0
- Bytes: 10,074,070 · asset tree SHA-256: `961a8236b23c09f305174ca15216da47c4289a09493cad73e9bc69734b21edf8`

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `raw/ambientcg/Ice003/Ice003_1K-JPG.zip` | 5,037,978 | `df5279cdfd8b2f9adac595086bc5a17a96492647eabd9459d2ccb77358f86325` |
| `raw/ambientcg/Ice003/extracted/Ice003.png` | 250,960 | `8d1f685ced01502050376625efef3f540e10fdad200637d167baca9c71cec236` |
| `raw/ambientcg/Ice003/extracted/Ice003_1K-JPG.blend` | 1,099,412 | `50a5b7fcbc2e6043db61eec7d8f8e5fe8c02b42246777a7162299de1f9c46e47` |
| `raw/ambientcg/Ice003/extracted/Ice003_1K-JPG.mtlx` | 2,227 | `fd8c1d55525d8aabc27b0a710e8ac3040d8f63f1cdb2237aba82d4d743ee0035` |
| `raw/ambientcg/Ice003/extracted/Ice003_1K-JPG.tres` | 796 | `9aa784d76533091031e9315cff520cd4c7409404cc76a3fa93ff21e3a55e7e0d` |
| `raw/ambientcg/Ice003/extracted/Ice003_1K-JPG.usdc` | 2,906 | `87074f3c997f197f4f7ae34fe594b68ede25dd503ac2d4245c2d7d0e1de32f3f` |
| `raw/ambientcg/Ice003/extracted/Ice003_1K-JPG_Color.jpg` | 974,261 | `faee9ddb462d05bc96ebd3a4d412d229381e1d188abf777102e08aa4e696740a` |
| `raw/ambientcg/Ice003/extracted/Ice003_1K-JPG_Displacement.jpg` | 430,334 | `4ba9ae13701290bc5a1ceb152623a155c8a1b64913b8a9783d865ef45980f57a` |
| `raw/ambientcg/Ice003/extracted/Ice003_1K-JPG_NormalDX.jpg` | 907,837 | `b01b2a534fee34e709fa071942effe61e0463ae684f739753362196f216ec34d` |
| `raw/ambientcg/Ice003/extracted/Ice003_1K-JPG_NormalGL.jpg` | 905,442 | `1936328a2bda1a9d3138b448d088c523566bfe72bd423126833d7c5a48ecae89` |
| `raw/ambientcg/Ice003/extracted/Ice003_1K-JPG_Roughness.jpg` | 461,917 | `f182ae0a3a167832233d3243fc94b966d0d99f8a71ed625b483f2c9fbf7efb46` |

## Verification

Run from the repo root:

```bash
python3 tools/cc0/fetch.py     # download raw set into tools/cc0/raw/ and rewrite manifest.json
python3 tools/cc0/verify.py    # check JSON, file existence, byte sizes, SHA-256, glTF triangle counts
```

`verify.py` output on this round:

```text
assets: 14 (unique ids: 14)
files verified: 70
total raw size (manifest files): 42248342 bytes (40.29 MiB)
total raw size (all files under raw/): 42248342 bytes (40.29 MiB)
total raw polygon count (Poly Haven metadata): 213706
total glTF triangles (measured): 180286
PASS: manifest valid, all files exist, all hashes match.
```

## Attribution note

CC0 1.0 Universal requires **no attribution** and imposes no redistribution restriction, but these authors are credited anyway and their names are kept in `manifest.json`:

- **Dario Barresi** — rock_face_01, rock_face_02, rock_face_03 (Photography)
- **Greg Zaal** — moon_rock_02 (Photography), moon_rock_04 (Photography)
- **Jenelle van Heerden** — rock_07, rock_09, moon_rock_02 (Processing), moon_rock_04 (Processing)
- **Josh Dean** — street_lamp_01
- **Rico Cilliers** — rock_face_02 (processing), moon_rock_02 (Photography), moon_rock_04 (Photography), dry_branches_medium_01, rock_face_03 (Processing)
- **Rob Tuytel** — tree_stump_01, snow_02, snow_03
- **Sebastian Platen** — stone_fire_pit
- **ambientCG (Struffel Productions)** — Ice003

Suggested credit line: *“CC0 assets from Poly Haven (Jenelle van Heerden, Dario Barresi, Rico Cilliers, Greg Zaal, Rob Tuytel, Josh Dean, Sebastian Platen) and ambientCG.”*

## Why not Unity Asset Store or Sketchfab?

- **Unity Asset Store:** the Standard Unity Asset Store EULA licenses assets for use inside Unity projects and restricts redistribution of the raw/source assets (models, textures, zips) as standalone files. Committing third-party raw models/textures to this public repo (and re-packaging them outside Unity) would breach that EULA, and the store API requires a Unity account/publisher credentials rather than open anonymous downloads.
- **Sketchfab:** licences are per-model, not site-wide — many models are CC-BY, CC-BY-NC, or all-rights-reserved rather than CC0, and download/API access requires OAuth authentication. Per-model licence tracking plus auth makes it unsuitable for a reproducible, anonymous fetch script and a hard CC0-only committed pipeline.
- **Poly Haven + ambientCG:** every asset is CC0 1.0 Universal, the licence is stated site-wide and per-asset metadata is public, and the APIs/download URLs are unauthenticated, so `fetch.py` can reproduce the exact verified set and downstream Blender derivatives can be committed without EULA or attribution entanglement.
