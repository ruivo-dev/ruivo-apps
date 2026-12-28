"""biome_palette.py - palette + PBR material table for the Blood Summit Rush
biome hero-asset pack (second pack: map-defining obstacle set pieces).

Reuses the base `palette.MATERIALS` / `palette.hex_lin` slots verbatim and adds
the biome-specific material slots requested for the second pack.  The base
palette.py is never edited: consumers merge `BIOME_MATERIALS` into
`palette.MATERIALS` (in-process, at build/convert/preview time) and emit the
merged slot table into apps/blood-summit-rush/render/assets/models/biome/materials.js
(which itself imports the untouched base ../materials.js).

Colours are authored as sRGB hex; hex_lin converts to linear-sRGB so the
Three.js runtime (Color.setRGB linear) and Eevee previews agree.  Vertex
colours in the models are linear multipliers on `base`.
"""

from palette import MATERIALS, MODEL_META, TRI_BUDGET, hex_lin, srgb_to_linear_channel  # noqa: F401

# New material slots owned by the biome pack.  Names avoid colliding with the
# base palette so a merged map can carry both packs.
BIOME_MATERIALS = {
    # petrified giant bone / fossil ivory
    "bone":      {"base": "#cfc7ae", "metalness": 0.00, "roughness": 0.82},
    # thick snow blankets on pitched roofs, ledges and drift caps
    "snowRoof":  {"base": "#eef5ff", "metalness": 0.00, "roughness": 0.78},
    # weathered structural timber (lodge gate, belfry, avalanche gate, derrick)
    "timber":    {"base": "#8a5a34", "metalness": 0.00, "roughness": 0.86},
    # red sandstone for Redhorn mesa monoliths and canyon derrick footings
    "redRock":   {"base": "#b4532f", "metalness": 0.00, "roughness": 0.90},
    # deep glacial blue ice (bore arch, icebreaker floe)
    "iceBlue":   {"base": "#3f9fe0", "metalness": 0.05, "roughness": 0.22},
    # luminous magenta neon (Glassfall crown ribbing)
    "neonPink":  {"base": "#ff4fc8", "metalness": 0.00, "roughness": 0.28,
                  "emissive": "#ff2bb6", "emissiveIntensity": 2.2},
    # bright faceted glass crystal (Glassfall spires + crown spikes); a light
    # base so vertex colours carry indigo -> magenta -> icy white gradients
    "crystal":   {"base": "#c6b3fb", "metalness": 0.12, "roughness": 0.18,
                  "emissive": "#5f3fd6", "emissiveIntensity": 0.18},
    # weathered structural steel (storm tower, derrick lattice, ship hull trim)
    "steel":     {"base": "#7c8896", "metalness": 0.72, "roughness": 0.40},
    # warm amber lantern / lit window / rune glow
    "lantern":   {"base": "#ffd58a", "metalness": 0.00, "roughness": 0.32,
                  "emissive": "#ffb347", "emissiveIntensity": 1.2},
}

# Delivery order of the biome pack.
BIOME_MODEL_ORDER = [
    "peak_lodge_gate",
    "needle_spire",
    "giant_ribcage",
    "red_obelisk",
    "storm_belltower",
    "glass_crown_spire",
    "blue_bore_arch",
    "icebreaker_wreck",
    "avalanche_gate",
    "quarry_derrick",
]

# Triangle budgets (min, max) enforced by biome_assets.py and verify_biome.mjs.
BIOME_TRI_BUDGET = {
    "peak_lodge_gate":  (1200, 1800),
    "needle_spire":     (600, 1000),
    "giant_ribcage":    (1400, 2200),
    "red_obelisk":      (700, 1200),
    "storm_belltower":  (900, 1500),
    "glass_crown_spire": (1200, 1800),
    "blue_bore_arch":   (1200, 1800),
    "icebreaker_wreck": (1200, 1800),
    "avalanche_gate":   (500, 900),
    "quarry_derrick":   (900, 1400),
}

# Human-facing metadata baked into each model module (biomeModelInfo).
BIOME_MODEL_META = {
    "peak_lodge_gate": {
        "map": "The Peak (alpine) + Mirror Tarn",
        "pivot": "ground centre (0,0,0); legs seat at y=0, embeds 0.8 m below for slopes",
        "axes": "X span (~70 m), Y up (~33 m), Z depth (~13 m); forward -Z (gate opening faces Z)",
        "scale": "metres (1 unit = 1 m); scale uniformly 0.85-1.15 for corridor fit",
    },
    "needle_spire": {
        "map": "Needle Ridge (jagged chute)",
        "pivot": "base centre (0,0,0); rock skirt embeds 0.8 m below y=0",
        "axes": "Y up (~45 m), X/Z base spread (~12 m); beacon tip at +Y",
        "scale": "metres; randomise yaw; scale 0.7-1.15 for shard families",
    },
    "giant_ribcage": {
        "map": "Hollow Giant (bowl / giant)",
        "pivot": "ground centre (0,0,0); rib feet embed 1.2 m below y=0",
        "axes": "X span (~90 m), Y up (~58 m), Z depth (~25 m); tunnel runs along Z",
        "scale": "metres; rib arch clears ~44 m half-width and ~46 m under spine",
    },
    "red_obelisk": {
        "map": "Redhorn (mesas / red obelisk)",
        "pivot": "base centre (0,0,0); bottom terrace seats at y=0 (embeds 0.4 m)",
        "axes": "Y up (~50 m); square terraces 24 m across, ~15 m shaft; faces X/Z",
        "scale": "metres; yaw 0/90/180/270 aligns glyph faces to corridor",
    },
    "storm_belltower": {
        "map": "Gale Pass (Weeping Wall)",
        "pivot": "base centre (0,0,0); rock plinth embeds 1.0 m below y=0",
        "axes": "Y up (~38.5 m to vane tip), base ~15 m across, belfry + bell at ~23-28 m",
        "scale": "metres; vane arrow points -Z at yaw 0",
    },
    "glass_crown_spire": {
        "map": "Glassfall (Glass Crown)",
        "pivot": "ground centre (0,0,0); twin spire bases seat at y=0 (embed 0.5 m)",
        "axes": "X span (~80 m), Y up (~68 m crown, ~52 m arch apex), Z depth (~20 m)",
        "scale": "metres; neon ribs and crown face both +/-Z",
    },
    "blue_bore_arch": {
        "map": "Glacier Bores (Blue Bore)",
        "pivot": "ground centre (0,0,0); feet/drifts embed 1.5 m below y=0",
        "axes": "X span (~95 m), Y up (~54 m), Z depth (~24 m); bore opening ~66 m wide x 38 m high",
        "scale": "metres; fly-through axis Z, both faces detailed",
    },
    "icebreaker_wreck": {
        "map": "Glacier Bores (signature landmark)",
        "pivot": "waterline/ice-plane centre (0,0,0); ice floe crosses y=0",
        "axes": "Z length (~36 m, bow -Z, stern +Z), X beam (~17 m), Y up (~24 m mast)",
        "scale": "metres; bow pitched down / stern lifted ~7 deg so prop clears ice",
    },
    "avalanche_gate": {
        "map": "The Peak / Needle corridor variety",
        "pivot": "ground centre (0,0,0); footings embed 0.6 m below y=0",
        "axes": "X span (~31 m), Y up (~13 m), Z depth (~4 m); baffles face -Z/+Z",
        "scale": "metres; scale 0.9-1.1",
    },
    "quarry_derrick": {
        "map": "Redhorn",
        "pivot": "base centre (0,0,0); footings embed 0.8 m below y=0",
        "axes": "Y up (~41 m sheave crown), base ~13 m square; jib boom + bucket swing -Z/-X",
        "scale": "metres; yaw to face boom toward valley centre",
    },
}


def merged_materials():
    """Base palette + biome slots (a fresh dict; base dict is not mutated)."""
    out = dict(MATERIALS)
    out.update(BIOME_MATERIALS)
    return out


def merged_meta():
    out = dict(MODEL_META)
    out.update(BIOME_MODEL_META)
    return out


def merged_budgets():
    out = dict(TRI_BUDGET)
    out.update(BIOME_TRI_BUDGET)
    return out
