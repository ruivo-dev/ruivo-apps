"""pilot_palette.py - palette + PBR material table for the Blood Summit Rush
PILOT detail-kit asset pack (second character pack: Blender-authored parts
that replace the procedural wingsuit flyer's primitive helmet, visor,
backpack, harness, boots and gloves).

Reuses the base `palette.MATERIALS` slots verbatim (metal, dark, warning,
lamp, cyan) and adds pilot-specific slots (pilotShell, pilotSuit,
pilotAccent, visorGlass, rubberGrip, webbing, alloy).  The base palette.py is
never edited: consumers merge `PILOT_MATERIALS` into `palette.MATERIALS`
in-process and emit the merged slot table into
apps/blood-summit-rush/render/assets/models/pilot/materials.js (which itself
imports the untouched base ../materials.js).

Colours are authored as sRGB hex; hex_lin converts to linear-sRGB so the
Three.js runtime (Color.setRGB linear) and Eevee previews agree.  Vertex
colours in the models are linear multipliers on `base`.

Livery tinting (see render/models.js `createFlyerModel` colour map):
  pilotShell  -> c.helmet   (helmet shell, pack fairings, boot/glove guards)
  pilotSuit   -> c.suit     (boot + glove fabric)
  pilotAccent -> c.accent   (helmet fin/spine, pack shell, harness pad, cuffs)
Hardware / glass / rubber / webbing are fixed expedition materials; `lamp`
and `cyan` carry the strobe / indicator emissives.
"""

from palette import MATERIALS, MODEL_META, TRI_BUDGET, hex_lin, srgb_to_linear_channel  # noqa: F401

# New material slots owned by the pilot pack.  Names avoid colliding with the
# base palette (and biome pack) so a merged map can carry all packs.
PILOT_MATERIALS = {
    # Ceramic-gloss helmet shell + light livery fairings. Near-white base so a
    # runtime tint (c.helmet) sets the livery colour; vertex colours shade it.
    "pilotShell":  {"base": "#f1f1ec", "metalness": 0.30, "roughness": 0.27},
    # Technical ripstop suit fabric for boots + gloves. Near-white base so a
    # runtime tint (c.suit) sets the suit colour.
    "pilotSuit":   {"base": "#ededed", "metalness": 0.05, "roughness": 0.66},
    # Painted accent composite panels (pack shell, helmet fin/spine, harness
    # chest pad, cuffs, boots). Near-white base so tint (c.accent) sets it.
    "pilotAccent": {"base": "#e4e4e4", "metalness": 0.20, "roughness": 0.42},
    # Curved tinted visor glass: deep cold blue, glossy, faint cool emission
    # (runtime material adds MeshPhysicalMaterial clearcoat).
    "visorGlass":  {"base": "#0b1626", "metalness": 0.55, "roughness": 0.06,
                    "emissive": "#17334f", "emissiveIntensity": 0.55},
    # Soft-touch rubber for boot soles/tread, glove grip pads and bumpers.
    "rubberGrip":  {"base": "#14171c", "metalness": 0.02, "roughness": 0.88},
    # Woven harness webbing / straps / zip tape.
    "webbing":     {"base": "#2f343c", "metalness": 0.03, "roughness": 0.84},
    # Machined bright alloy for buckles, D-rings, canister clamps, zip pulls.
    "alloy":       {"base": "#b9c4d2", "metalness": 0.78, "roughness": 0.28},
}

# Delivery order of the pilot pack.
PILOT_MODEL_ORDER = [
    "helmet_detail",
    "visor_detail",
    "pack_detail",
    "harness_detail",
    "boot_detail",
    "glove_detail",
]

# Triangle budgets (min, max) enforced by pilot_kit.py and verify_pilot.mjs.
PILOT_TRI_BUDGET = {
    "helmet_detail":  (1500, 2200),
    "visor_detail":   (300, 700),
    "pack_detail":    (900, 1500),
    "harness_detail": (500, 900),
    "boot_detail":    (300, 600),
    "glove_detail":   (250, 500),
}

# Human-facing metadata baked into each model module (pilotModelInfo).
PILOT_MODEL_META = {
    "helmet_detail": {
        "pivot": "head centre (local to render/models.js head group at (0, 0.1, -0.64))",
        "axes": "head points -Z, up +Y, belly -Y; helmet sits on head origin",
        "scale": "1 unit = flyer group-local units; place at (0, 0.1, -0.64) under head, scale 1.0",
    },
    "visor_detail": {
        "pivot": "head centre (same origin as helmet_detail)",
        "axes": "lens faces -Z; up +Y; wraps front of helmet",
        "scale": "1 unit = flyer group-local units; place at (0, 0.1, -0.64) under head, scale 1.0",
    },
    "pack_detail": {
        "pivot": "pack mount centre (torso back), +Y above torso, -Z toward shoulders",
        "axes": "X width, +Y up/outboard, -Z shoulders, +Z tail/fin/strobe",
        "scale": "1 unit = flyer group-local units; place at (0, 0.2, 0.14), scale 1.0",
    },
    "harness_detail": {
        "pivot": "torso centre (matches procedural torso capsule origin)",
        "axes": "X across chest, -Y chest/belly, +Y back, -Z shoulders, +Z waist",
        "scale": "1 unit = flyer group-local units; place at (0, 0.02, 0.03), scale 1.0",
    },
    "boot_detail": {
        "pivot": "ankle / shin attachment point",
        "axes": "toe -Z, sole -Y, ankle cuff +Y; X across foot",
        "scale": "1 unit = flyer group-local units; attach to shin at (0, -0.005, 0.25) with rotation.y = PI",
    },
    "glove_detail": {
        "pivot": "wrist centre",
        "axes": "fingers -Z, back of hand +Y, palm/grip pad -Y; symmetric in X",
        "scale": "1 unit = flyer group-local units; attach to fore at wristLocal, -Z aimed along cuffDir",
    },
}
