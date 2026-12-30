"""wingsuit_palette.py - palette + PBR material table for the Blood Summit Rush
WINGSUIT kit (Blender-authored complete body + wing replacement for the
procedural wingsuit pilot: torso, pelvis, neck, upper/fore arms, thighs, shins
and character-specific sculpted cambered wing membranes).

Reuses the base `palette.MATERIALS` and `pilot_palette.PILOT_MATERIALS` slots
so models can share hardware slots (webbing, alloy, rubberGrip) with the pilot
detail kit. Adds WINGSUIT slots whose near-white bases accept runtime livery
tints (suit, accent, membrane), matching the existing render/models.js palette.

Colours are authored as sRGB hex; hex_lin converts to linear-sRGB so the
Three.js runtime (Color.setRGB linear) and Eevee previews agree.  Vertex
colours in the models are linear multipliers on `base`.
"""

from palette import MATERIALS, MODEL_META, TRI_BUDGET, hex_lin, srgb_to_linear_channel  # noqa: F401
from pilot_palette import PILOT_MATERIALS  # noqa: F401

WINGSUIT_MATERIALS = {
    # Technical ripstop wingsuit fabric. Near-white base so a runtime tint
    # (c.suit) sets the livery colour; vertex colours shade seams/folds.
    "wingsuitSuit":     {"base": "#ededed", "metalness": 0.05, "roughness": 0.66},
    # Shadowed under-panel / gusset fabric. Near-white base tinted by
    # shadeColor(c.suit, 0.62) at runtime.
    "wingsuitDark":     {"base": "#d4d7dc", "metalness": 0.08, "roughness": 0.76},
    # Painted composite accent panels (shoulder cowls, knee/elbow caps, livery
    # wingtip panels, fin). Near-white base tinted by c.accent.
    "wingsuitAccent":   {"base": "#e4e4e4", "metalness": 0.20, "roughness": 0.42},
    # Main wing membrane: near-white base tinted by c.membrane, DoubleSide in
    # the runtime material with a faint emissive lift.
    "wingsuitMembrane": {"base": "#eeeeee", "metalness": 0.04, "roughness": 0.56},
    # Raised wing rib / panel seam strips; tinted by shadeColor(c.membrane, 0.62).
    "wingsuitSeam":     {"base": "#d2d5db", "metalness": 0.18, "roughness": 0.52},
    # Leading/trailing edge aero trim and tip fin rails; tinted by dark accent.
    "wingsuitTrim":     {"base": "#e4e4e4", "metalness": 0.30, "roughness": 0.38},
    # Wingtip navigation light lens (pulses with the pack strobe).
    "wingsuitGlow":     {"base": "#eef8ff", "metalness": 0.0, "roughness": 0.28,
                         "emissive": "#cfe9ff", "emissiveIntensity": 2.0},
}

WING_CHARACTERS = [
    "kestrel",
    "swift",
    "albatross",
    "harrier",
    "merlin",
    "condor",
    "kite",
    "raven",
]

# Exact wing planform parameters, mirrored from render/models.js WING_SHAPES so
# the Blender wing silhouette matches the arm/wrist attachment points and the
# per-character flight identity.
WING_SHAPES = {
    "kestrel":   dict(span=0.96, root=0.62, tip=0.24, sweep=0.17, droop=-0.045, jag=0.010, fin=0.16, dihedral=0.02, ribs=4),
    "swift":     dict(span=0.86, root=0.58, tip=0.17, sweep=0.30, droop=-0.095, jag=0.012, fin=0.20, dihedral=-0.01, ribs=3),
    "albatross": dict(span=1.20, root=0.60, tip=0.19, sweep=0.11, droop=-0.015, jag=0.000, fin=0.13, dihedral=0.045, ribs=6),
    "harrier":   dict(span=0.88, root=0.73, tip=0.30, sweep=0.21, droop=-0.035, jag=0.048, fin=0.27, dihedral=0.01, ribs=4),
    "merlin":    dict(span=0.90, root=0.55, tip=0.17, sweep=0.26, droop=-0.060, jag=0.026, fin=0.19, dihedral=0.0, ribs=3),
    "condor":    dict(span=1.24, root=0.70, tip=0.24, sweep=0.13, droop=0.004, jag=0.000, fin=0.12, dihedral=0.05, ribs=6),
    "kite":      dict(span=1.04, root=0.66, tip=0.22, sweep=0.15, droop=-0.035, jag=0.004, fin=0.15, dihedral=0.025, ribs=4),
    "raven":     dict(span=0.94, root=0.67, tip=0.26, sweep=0.23, droop=-0.055, jag=0.072, fin=0.23, dihedral=0.012, ribs=5),
}

WINGSUIT_MODEL_ORDER = [
    "body_core",
    "body_neck",
    "body_upper_arm",
    "body_forearm",
    "body_thigh",
    "body_shin",
] + ["wing_" + n for n in WING_CHARACTERS]

# Triangle budgets (min, max) enforced by wingsuit_kit.py and verify_wingsuit.mjs.
WINGSUIT_TRI_BUDGET = {
    "body_core":       (900, 1800),
    "body_neck":       (250, 500),
    "body_upper_arm":  (350, 800),
    "body_forearm":    (220, 550),
    "body_thigh":      (350, 800),
    "body_shin":       (220, 550),
}
for _n in WING_CHARACTERS:
    WINGSUIT_TRI_BUDGET["wing_" + _n] = (550, 1250)

WINGSUIT_MODEL_META = {
    "body_core": {
        "pivot": "flyer group centre (torso capsule origin (0, 0.02, 0.03))",
        "axes": "head -Z, belly -Y, back +Y; includes sculpted torso, pelvis, tail fairing",
        "scale": "1 unit = flyer group-local units; add under group at (0, 0, 0), scale 1.0",
    },
    "body_neck": {
        "pivot": "neck attach under head group (0, -0.005, 0.13)",
        "axes": "head -Z, up +Y; collar joins helmet to sculpted torso",
        "scale": "1 unit = flyer group-local units; add under head at (0, -0.005, 0.13)",
    },
    "body_upper_arm": {
        "pivot": "shoulder joint (local origin), limb axis +Y, canonical length 0.5",
        "axes": "+Y from shoulder to elbow; sleeve + shoulder cowl + elbow pad",
        "scale": "place at shoulder, quaternion +Y -> dir, scale.y = len / 0.5",
    },
    "body_forearm": {
        "pivot": "elbow joint (local origin), limb axis +Y, canonical length 0.5",
        "axes": "+Y from elbow to wrist; tapered sleeve + cuff",
        "scale": "place at origin of fore group, quaternion +Y -> wristLocal, scale.y = len / 0.5",
    },
    "body_thigh": {
        "pivot": "hip joint (0, 0, -0.03) in leg group, limb axis +Z",
        "axes": "+Z toward knee; sculpted thigh + knee armor cap",
        "scale": "1 unit = flyer group-local units; add under leg at (0, 0, 0)",
    },
    "body_shin": {
        "pivot": "knee joint (0, 0, 0) in shin group, limb axis +Z",
        "axes": "+Z toward ankle; sculpted shin + ankle cuff; boot_detail attaches at (0, -0.005, 0.25)",
        "scale": "1 unit = flyer group-local units; add under shin at (0, 0, 0)",
    },
}
for _n in WING_CHARACTERS:
    WINGSUIT_MODEL_META["wing_" + _n] = {
        "pivot": "wing root group at (side * 0.19, 0.055, -0.24); authored for side +X",
        "axes": "+X spanwise outboard, -Z forward/leading edge, +Y top surface; closed airfoil shell + ribs + trim + tip fin + light",
        "scale": "1 unit = flyer group-local units; add right at scale 1.0, left with mirrorX: true",
    }
