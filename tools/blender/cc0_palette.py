"""cc0_palette.py - palette, build metadata and grading rules for the Blood Summit
Rush CC0-normalised prop pack (third pack: scanned Poly Haven / ambientCG raw
models normalised through Blender into the expedition art language).

Reuses the base `palette.MATERIALS` slots verbatim (stone, dark, metal, warning,
...) and adds the CC0-pack-specific slots requested for this round (rock,
snowRoof, timber, lantern) without editing `palette.py` or
`render/assets/models/materials.js`.  `snowRoof`, `timber` and `lantern` match
the biome pack's values so both packs agree visually when instanced together.

Colours are authored as sRGB hex; hex_lin converts to linear-sRGB so the
Three.js runtime (Color.setRGB linear) and Eevee previews agree.  Vertex colours
in the models are linear multipliers on `base`.
"""

from palette import MATERIALS, hex_lin, srgb_to_linear_channel  # noqa: F401

# New material slots owned by the CC0 pack.  Names avoid colliding with the
# base palette; the merged table is emitted into
# apps/blood-summit-rush/render/assets/models/cc0/materials.js, which imports the
# untouched base ../materials.js and adds these.
CC0_MATERIALS = {
    # foothold: weathered grey-brown bark / weathered timber for forest floor
    "bark":     {"base": "#8f7d6b", "metalness": 0.00, "roughness": 0.92},
    # warm grey-brown alpine rock (boulders, cliff bands, valley flanks)
    "rock":     {"base": "#a89a8c", "metalness": 0.00, "roughness": 0.90},
    # thick snow blankets / caps (same spec as biome snowRoof)
    "snowRoof": {"base": "#eef5ff", "metalness": 0.00, "roughness": 0.78},
    # weathered timber (stump, branches; same spec as biome timber)
    "timber":   {"base": "#8a5a34", "metalness": 0.00, "roughness": 0.86},
    # warm amber lantern / embers (same spec as biome lantern)
    "lantern":  {"base": "#ffd58a", "metalness": 0.00, "roughness": 0.32,
                 "emissive": "#ffb347", "emissiveIntensity": 1.2},
}


def merged_materials():
    """Base palette slots + CC0 slots (fresh dict; base is never mutated)."""
    out = dict(MATERIALS)
    out.update(CC0_MATERIALS)
    return out


# Delivery order of the CC0 pack.
CC0_MODEL_ORDER = [
    "rock_07",
    "rock_09",
    "rock_face_01",
    "rock_face_02",
    "moon_rock_02",
    "moon_rock_04",
    "tree_stump_01",
    "dry_branches_medium_01",
    "street_lamp_01",
    "stone_fire_pit",
]

# Triangle budgets (min, max) enforced by cc0_normalize.py and verify_cc0.mjs.
CC0_TRI_BUDGET = {
    "rock_07":                (700, 1200),
    "rock_09":                (700, 1200),
    "rock_face_01":           (700, 1200),
    "rock_face_02":           (700, 1200),
    "moon_rock_02":           (400, 700),
    "moon_rock_04":           (400, 700),
    "tree_stump_01":          (600, 1100),
    "dry_branches_medium_01": (600, 1100),
    "street_lamp_01":         (600, 1000),
    "stone_fire_pit":         (400, 700),
}

# Hard cap for the whole pack (sum of triangles across all 10 models).
CC0_TOTAL_TRI_CAP = 9000

# Per-model decimation target and uniform size normalisation.
#   size: ("max", metres) scales the largest AABB axis to metres
#         ("height", metres) scales the glTF Y (up) extent to metres
# Pivot rule (all models): base centre -> X/Z AABB centred on 0, ground contact
# at y = 0, lowest geometry (embed skirt) at y = -0.1 m.
CC0_BUILD = {
    "rock_07":                {"tris": 900,  "size": ("max", 2.4)},
    "rock_09":                {"tris": 800,  "size": ("max", 2.0)},
    "rock_face_01":           {"tris": 1050, "size": ("height", 4.6), "yaw": 180.0},
    "rock_face_02":           {"tris": 1100, "size": ("height", 4.2), "yaw": 180.0},
    "moon_rock_02":           {"tris": 560,  "size": ("height", 0.82)},
    "moon_rock_04":           {"tris": 560,  "size": ("max", 1.1)},
    "tree_stump_01":          {"tris": 950,  "size": ("height", 0.66)},
    "dry_branches_medium_01": {"tris": 850,  "size": ("max", 2.2)},
    "street_lamp_01":         {"tris": 900,  "size": ("height", 3.4)},
    "stone_fire_pit":         {"tris": 600,  "size": ("max", 1.15)},
}

# Base foot embed (lowest geometry sits at y = -EMBED).
CC0_EMBED = 0.10

# Vertex colour grade per material slot.  The scan diffuse is UV-sampled into
# linear RGB, normalised against its own mean, desaturated, then remapped into
# the expedition palette:
#   lumRel = L / meanL
#   out_c  = m0 * lumRel^contrast * (1 + (chromaRel_c - 1) * sat) * tint_c
# clamped to [lo, hi] (linear multipliers on the slot base colour).
CC0_GRADES = {
    "rock":     {"m0": 0.72, "contrast": 0.66, "sat": 0.16, "tint": (1.01, 0.98, 0.93), "lo": 0.18, "hi": 1.0},
    "stone":    {"m0": 0.58, "contrast": 0.78, "sat": 0.10, "tint": (0.94, 0.98, 1.06), "lo": 0.14, "hi": 1.0},
    "bark":     {"m0": 0.66, "contrast": 0.70, "sat": 0.18, "tint": (0.98, 0.97, 0.94), "lo": 0.16, "hi": 1.0},
    "dark":     {"m0": 0.72, "contrast": 0.45, "sat": 0.10, "tint": (1.00, 1.00, 1.00), "lo": 0.25, "hi": 1.0},
    "timber":   {"m0": 0.58, "contrast": 0.66, "sat": 0.14, "tint": (0.99, 0.97, 0.92), "lo": 0.16, "hi": 1.0},
    "metal":    {"m0": 0.74, "contrast": 0.50, "sat": 0.12, "tint": (0.96, 0.99, 1.04), "lo": 0.25, "hi": 1.0},
    "lantern":  {"m0": 0.88, "contrast": 0.35, "sat": 0.08, "tint": (1.00, 1.00, 1.00), "lo": 0.45, "hi": 1.0},
    "snowRoof": {"m0": 0.90, "contrast": 0.28, "sat": 0.10, "tint": (0.97, 0.99, 1.04), "lo": 0.66, "hi": 1.0},
    "warning":  {"m0": 0.55, "contrast": 0.42, "sat": 0.10, "tint": (1.00, 0.96, 0.90), "lo": 0.28, "hi": 1.0},
}

# Face -> material slot rules per model (applied after decimation so patches
# follow final topology).  Every model starts with `base_slot`; optional rules
# override faces.  "snow_cap": up-facing faces above a height fraction,
# gated by a deterministic patch noise; capped to max_frac of all faces.
CC0_SLOTS = {
    "rock_07": {"base": "rock",
                "snow_cap": {"ny": 0.64, "min_h": 0.48, "noise": 0.40, "seed": 1.7, "max_frac": 0.30}},
    "rock_09": {"base": "rock",
                "snow_cap": {"ny": 0.66, "min_h": 0.30, "noise": 0.46, "seed": 2.3, "max_frac": 0.42}},
    "rock_face_01": {"base": "rock",
                     "snow_cap": {"ny": 0.56, "min_h": 0.46, "noise": 0.48, "seed": 3.1, "max_frac": 0.22}},
    "rock_face_02": {"base": "rock",
                     "snow_cap": {"ny": 0.58, "min_h": 0.46, "noise": 0.44, "seed": 4.6, "max_frac": 0.28}},
    "moon_rock_02": {"base": "stone"},
    "moon_rock_04": {"base": "stone"},
    "tree_stump_01": {"base": "bark",
                      "snow_cap": {"ny": 0.66, "min_h": 0.42, "noise": 0.36, "seed": 5.2, "max_frac": 0.42}},
    "dry_branches_medium_01": {"base": "bark",
                               "snow_cap": {"ny": 0.66, "min_h": 0.0, "noise": 0.46, "seed": 6.4, "max_frac": 0.08}},
    # body: cast-iron base -> dark below `base_split` fraction, steel above;
    # glass panes -> lantern (0.62 lit), bulb -> lantern (1.0)
    "street_lamp_01": {"base": "metal", "lamp": {"split": 0.16, "glass": "lantern", "bulb": "lantern"}},
    # ring stones -> stone; interior bed (low, inner radius) -> dark ash;
    # innermost ember patch -> warning
    "stone_fire_pit": {"base": "stone", "fire": {"bed_r": 0.42, "ember_r": 0.11}},
}

# Human-facing metadata baked into each model module (cc0ModelInfo).
CC0_MODEL_META = {
    "rock_07": {
        "pivot": "base centre (0,0,0); ground contact y=0, embedded skirt to y=-0.1",
        "axes": "Y up, -Z forward; long boulder lying along Z",
        "scale": "metres (uniform scale normalised from 0.17x0.14x0.32 m scan)",
    },
    "rock_09": {
        "pivot": "base centre (0,0,0); ground contact y=0, embedded skirt to y=-0.1",
        "axes": "Y up, -Z forward; flat slab, long axis along Z",
        "scale": "metres (uniform scale normalised from 0.07x0.03x0.15 m scan)",
    },
    "rock_face_01": {
        "pivot": "base centre (0,0,0); ground contact y=0, embedded skirt to y=-0.1",
        "axes": "Y up; single-sided cliff band (detailed slope faces front -Z, rises toward +Z); place against terrain",
        "scale": "metres (uniform scale: 4.6 m tall cliff panel)",
    },
    "rock_face_02": {
        "pivot": "base centre (0,0,0); ground contact y=0, embedded skirt to y=-0.1",
        "axes": "Y up; single-sided overhanging cliff chunk (relief faces front -Z, rises toward +Z)",
        "scale": "metres (uniform scale: 4.2 m tall cliff chunk)",
    },
    "moon_rock_02": {
        "pivot": "base centre (0,0,0); ground contact y=0, embedded skirt to y=-0.1",
        "axes": "Y up; blocky mesa stone",
        "scale": "metres (uniform scale: 0.82 m tall)",
    },
    "moon_rock_04": {
        "pivot": "base centre (0,0,0); ground contact y=0, embedded skirt to y=-0.1",
        "axes": "Y up; flat scree slab, long axis along Z",
        "scale": "metres (uniform scale: 1.1 m long)",
    },
    "tree_stump_01": {
        "pivot": "base centre (0,0,0); ground contact y=0, roots skirt to y=-0.1",
        "axes": "Y up; root flare spreads in XZ, snow-capped cut top",
        "scale": "metres (uniform scale: 0.66 m tall old-growth stump)",
    },
    "dry_branches_medium_01": {
        "pivot": "base centre (0,0,0); ground contact y=0, embedded skirt to y=-0.1",
        "axes": "Y up; three fallen branches spanning XZ",
        "scale": "metres (uniform scale: 2.2 m spread)",
    },
    "street_lamp_01": {
        "pivot": "base centre (0,0,0); base flange seats at y=0, skirt to y=-0.1",
        "axes": "Y up; lantern crossarm along X, 3.4 m tall",
        "scale": "metres (uniform scale from 3.87 m scan)",
    },
    "stone_fire_pit": {
        "pivot": "base centre (0,0,0); ring stones seat at y=0, skirt to y=-0.1",
        "axes": "Y up; 1.15 m diameter ring, ash bed + embers inside",
        "scale": "metres (uniform scale from 1.45 m scan)",
    },
}

# Raw CC0 sources (read-only, git-ignored external path from the fetch step).
DEFAULT_RAW_ROOT = "/Users/ruivo/.t3/worktrees/repo/t3-90ced66e-f89cd4b575d0ecea/tools/cc0/raw"

# Raw surface texture sources for cc0_textures.py (all CC0 1.0 Universal).
CC0_TEXTURE_SOURCES = {
    "snow_diff": ("Poly Haven snow_02 diffuse", "textures/snow_02/snow_02_diff_1k.jpg"),
    "snow_nor": ("Poly Haven snow_02 normal (GL)", "textures/snow_02/snow_02_nor_gl_1k.jpg"),
    "ice_diff": ("ambientCG Ice003 color", "ambientcg/Ice003/extracted/Ice003_1K-JPG_Color.jpg"),
    "ice_nor": ("ambientCG Ice003 normal (GL)", "ambientcg/Ice003/extracted/Ice003_1K-JPG_NormalGL.jpg"),
}
