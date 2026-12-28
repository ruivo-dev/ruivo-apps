"""Shared palette + PBR material table for the Blood Summit Rush Blender asset pack.

Single source of truth used by:
  * tools/blender/bsr_kit.py      (Blender materials / preview renders)
  * tools/blender/glb_to_js.py    (materialSpec emitted into the runtime JS pack)

Colours are authored as sRGB hex; both consumers convert to linear-sRGB so the
Three.js runtime (Color.setRGB linear) and Eevee previews (Principled BSDF)
agree.  Vertex colours in the models are *linear multipliers* on `base`.
"""

import math


def srgb_to_linear_channel(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h):
    """'#rrggbb' -> (r, g, b) linear-sRGB floats."""
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear_channel(r), srgb_to_linear_channel(g), srgb_to_linear_channel(b))


# Material slot names are shared across models so render code can hoist one
# THREE.MeshStandardMaterial per slot name (and tint it per theme).
MATERIALS = {
    # structural metal (titanium / aluminium) - vertex colours shade panels
    "metal":    {"base": "#a3b0c2", "metalness": 0.62, "roughness": 0.36},
    # graphite / rubberised machinery, frames, housings
    "dark":     {"base": "#3a424f", "metalness": 0.50, "roughness": 0.52},
    # safety-orange hazard markings (bands, fin tips, pillar beacon)
    "warning":  {"base": "#ff6a1f", "metalness": 0.15, "roughness": 0.42,
                 "emissive": "#ff5a12", "emissiveIntensity": 0.22},
    # warm lit windows (gondola, river boat, airship)
    "emissive": {"base": "#ffc46e", "metalness": 0.0, "roughness": 0.35,
                 "emissive": "#ffb24f", "emissiveIntensity": 1.7},
    # cool-white headlights / running lights
    "lamp":     {"base": "#eef8ff", "metalness": 0.0, "roughness": 0.30,
                 "emissive": "#cfe9ff", "emissiveIntensity": 2.0},
    # red tail lights
    "tail":     {"base": "#ff3a26", "metalness": 0.10, "roughness": 0.40,
                 "emissive": "#ff2412", "emissiveIntensity": 1.5},
    # cyan energy accents / beacon cores
    "cyan":     {"base": "#5fe3ff", "metalness": 0.0, "roughness": 0.30,
                 "emissive": "#38d6ff", "emissiveIntensity": 1.5},
    # tinted glazing (car canopy, cabin glass)
    "glass":    {"base": "#1d3346", "metalness": 0.55, "roughness": 0.08},
    # blimp envelope fabric
    "canvas":   {"base": "#d9d2c3", "metalness": 0.03, "roughness": 0.74},
    # painted enamel bodywork (near-white base so vertex colours carry livery)
    "enamel":   {"base": "#e8ebee", "metalness": 0.18, "roughness": 0.40},
    # tyres, fenders
    "rubber":   {"base": "#202327", "metalness": 0.0, "roughness": 0.90},
    # deck planking, crates, barrels
    "wood":     {"base": "#b58a5c", "metalness": 0.0, "roughness": 0.82},
    # faceted ice, snow, frost
    "ice":      {"base": "#9fdcff", "metalness": 0.04, "roughness": 0.16},
    # rock, frozen cliff
    "stone":    {"base": "#8d9aab", "metalness": 0.04, "roughness": 0.86},
}

# Delivery order of the models in the JS pack.
MODEL_ORDER = [
    "fan_blade",
    "fan_shroud",
    "fan_hub",
    "airship",
    "gondola",
    "city_car",
    "river_boat",
    "ice_crystal",
    "icicle_pillar",
]

# Triangle budgets enforced by build_assets.py (min, max).
TRI_BUDGET = {
    "fan_blade":     (500, 1200),
    "fan_shroud":    (800, 1600),
    "fan_hub":       (500, 1000),
    "airship":       (1800, 3500),
    "gondola":       (500, 1000),
    "city_car":      (400, 900),
    "river_boat":    (500, 1100),
    "ice_crystal":   (400, 900),
    "icicle_pillar": (400, 1000),
}

# Metadata shown in docs / modelInfo().
MODEL_META = {
    "fan_blade": {
        "pivot": "hub centre (rotor axis = +Z), blade extends +X to x=1.0",
        "axes": "X radial, Y chord/tangential, Z thickness/rotor axis",
        "scale": "1 unit = rotor radius r (scale uniformly by r)",
    },
    "fan_shroud": {
        "pivot": "rotor centre (0,0,0), ring lies in XY plane",
        "axes": "X/Y radial (R=1.0), Z rotor axis (depth 0.18)",
        "scale": "1 unit = rotor radius r",
    },
    "fan_hub": {
        "pivot": "rotor centre (0,0,0), axis +Z, spinner nose points -Z",
        "axes": "X/Y radial (R=0.28), Z rotor axis",
        "scale": "1 unit = rotor radius r",
    },
    "airship": {
        "pivot": "envelope centre (0,0,0)",
        "axes": "Y up, nose -Z, +Z tail; ~41 m long",
        "scale": "metres",
    },
    "gondola": {
        "pivot": "roof grip / cable attachment at (0,0,0)",
        "axes": "Y up (cabin hangs below), length along Z",
        "scale": "metres",
    },
    "city_car": {
        "pivot": "ground centre (tyres touch y=0)",
        "axes": "Y up, nose -Z, +Z tail; length along Z",
        "scale": "metres",
    },
    "river_boat": {
        "pivot": "waterline centre (y=0 at waterline)",
        "axes": "Y up, bow -Z, transom +Z; length along Z",
        "scale": "metres",
    },
    "ice_crystal": {
        "pivot": "base centre (y=0 at ground contact)",
        "axes": "Y up; cluster spreads in XZ",
        "scale": "metres",
    },
    "icicle_pillar": {
        "pivot": "base centre (y=0 at ground contact)",
        "axes": "Y up; column rises along +Y",
        "scale": "metres",
    },
}
