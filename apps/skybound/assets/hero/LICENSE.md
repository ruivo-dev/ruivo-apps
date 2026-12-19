# Hero asset license

**Asset:** KayKit Character Pack: Adventurers 2.0 (Mage character + Rig_Medium animation clips)
**Author:** Kay Lousberg — https://www.kaylousberg.com
**License:** Creative Commons Zero v1.0 Universal (CC0-1.0) — https://creativecommons.org/publicdomain/zero/1.0/
**Source:** https://kaylousberg.itch.io/kaykit-adventurers
**Downloaded:** 2026-12-19 (free "Free 2.0" zip, 13,024,345 B)
**Proof:** the pack's own `License.txt` is committed next to this file. It states:
"License: (Creative Commons Zero, CC0) ... This content is free to use in personal,
educational and commercial projects." The itch.io page metadata also lists
"Asset license: Creative Commons Zero v1.0 Universal".

## Modifications made for Skybound

- Took `Characters/gltf/Mage.glb` only.
- Removed the `Mage_Hat` and `Mage_Cape` mesh nodes (Skybound uses its own
  procedural verlet cape; the wizard hat is not part of the hero design).
- Merged these clips from `Animations/gltf/Rig_Medium/Rig_Medium_General.glb`
  and `Rig_Medium_MovementBasic.glb` (same CC0 pack) onto the Mage skeleton:
  `idle` (Idle_A), `cruise` (Running_A), `climb` (Jump_Start), `brake` (Walking_C),
  `dash` (Jump_Full_Long), `strike_punch` (Throw), `strike_kick` (Jump_Full_Short),
  `hit` (Hit_A), `victory` (Spawn_Air).
- Downscaled the single `mage_texture` atlas from 1024x1024 to 512x512.
- Pruned unused data, deduplicated, welded.

No other files come from the pack. The resulting `hero.glb` is 585,924 B
(one 512x512 texture, 9 animation clips).
