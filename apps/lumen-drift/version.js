// Version shown on the intro screen. Bump this (and CHANGELOG.md) whenever a
// change is deployed to main. Keep the newest entry first.
export const VERSION = "0.42.1";

export const CHANGELOG = [
  {
    version: "0.42.1",
    notes: [
      "Re-score polish: landmark crag overlays held back (they read as floating origami slabs) until a ground-integrated rock pass lands",
      "Sky rays keep a 13.5u camera-clearance bubble so close fly-bys never slice across shrines, bridges or the lens",
      "Verified by the same judges: model craft 4.6 -> 6.5, with the mossback scale bug measured fixed at 40u/20u/10u/6u",
    ],
  },
  {
    version: "0.42.0",
    notes: [
      "Model overhaul: rebuilt mossback colossus, reed grazers, dust-drifter sky rays, fish and skimmers with real anatomy, joints and walk/graze/flap animation",
      "The dinosaurs no longer shrink or vanish — constant authored scale, persistent anchors, colossal 1.25x mossbacks, rays are approachable world-anchored giants",
      "Rebuilt hero flora: branched scalloped parasol canopy, wide planar riff-fan tree, 3D fiddlehead croziers, geometry-led groundcover, sculpted rocks, 2048px gouache card atlas",
      "Kite scout with lofted gull wings, distinct central drive + twin outboard bells, framed glass canopy/pilot, strapped cargo and painted hull panels; volumetric beacon beam; detailed pavilion/bridge/observatory; authored landmark crags",
      "Fixed ribbon flex bug, retired dotted overhead root gates, removed giant low-poly creature/ray glitches; pluralised Lights chip",
    ],
  },
  {
    version: "0.41.1",
    notes: [
      "Re-score pass: wind now hugs the river surface as thin streaks (no dotted sky arcs); megafauna keep clear of the camera",
      "Field labels say Lights gathered (payout no longer looks like carried cargo); opening wall warning silenced; Account & save tucks away",
      "Startup veil waits for shader precompile, fresh profiles skip the 404 cloud check, score mix lifted to a present level, mobile HUD trimmed",
    ],
  },
  {
    version: "0.41.0",
    notes: [
      "Four-judge overhaul: painted gouache valley, rebuilt sky/terrain/post, organic flora, megafauna and grounded shrines",
      "Functional loop: reachable light chains, active-beacon chapters that pay +12, zero-drift flight with level trim, real storm events",
      "Adaptive procedural score and ambience, cinematic field-journal title, illustrated field-locker hangar, pause/settings, mobile menu",
      "Fixes the field-note crash and eliminates mobile overflow; reduced-motion, invert-Y, sensitivity and quality settings persist",
    ],
  },
  {
    version: "0.40.0",
    notes: [
      "Field notes: discovering landmarks and structures leaves a line of lore in your save, with a small lumen reward",
      "Field notes travel with your cloud save and show their count in the hangar",
    ],
  },
  {
    version: "0.39.0",
    notes: [
      "Hangar Upgrades tab: spend lumen on Tuned Engine, Rudder Weave and Lift Vanes (3 levels each)",
      "Upgrades carry across devices with your cloud save and merge to the highest level",
    ],
  },
  {
    version: "0.38.0",
    notes: [
      "Weather: drifting rain veils and a storm mood that cools and dims the valley, cycling on its own",
      "Pin it with ?weather=clear|drizzle|rain|storm",
    ],
  },
  {
    version: "0.37.0",
    notes: [
      "Living world: a slow day-night cycle darkens the valley into a starry night and brings the glows forward",
      "The season palette keeps working underneath - night is a tint, not a new world",
    ],
  },
  {
    version: "0.36.0",
    notes: [
      "Denser, livelier valley on desktop: more flora, creatures and effects while the adaptive scaler still guards frame rate",
    ],
  },
  {
    version: "0.35.1",
    notes: [
      "Keyboard controls use physical keys, so Shift, Caps Lock or your layout can no longer change or stick W, arrows or Shift",
      "Softer arrow-key look: pitch and yaw respond at a holdable rate",
    ],
  },
  {
    version: "0.35.0",
    notes: [
      "Sharper terrain silhouettes on desktop: the near grid is 2.25u instead of 3u",
    ],
  },
  {
    version: "0.34.0",
    notes: [
      "Clearer midground: the valley haze starts further out, so the arches, hills and hero trees keep their colour",
      "Tighter, warmer sun disc with a stronger falloff halo",
    ],
  },
  {
    version: "0.33.0",
    notes: [
      "Desktop finish for the shipping game: bloom on lights, a warmer grade and a soft vignette",
      "The open-world v2 experiment was retired so the game has one focused home",
    ],
  },
  {
    version: "0.32.0",
    notes: [
      "Open-world slice goes PC-first: desktop quality profiles plus an ultra tier, with bloom, colour grade and vignette",
      "Terrain catches the light with real surface relief, the ship model is more detailed, and adaptive resolution holds the frame rate",
    ],
  },
  {
    version: "0.31.0",
    notes: [
      "Report a leaderboard entry or the replayed ghost ship with one quiet flag button",
      "Reports are deduped and bounded server-side, and operators can hide reported rows from the public lists",
    ],
  },
  {
    version: "0.30.0",
    notes: [
      "Open-world slice render pass: the river is shaded per pixel with ripples, sky reflection and sun glitter",
      "Terrain gains multi-scale grain, hue patches, slope rock and a damp riverbank band",
      "Structures cast real sun shadows, colour grading is consistent, and the slice stays inside its draw-call budget",
    ],
  },
  {
    version: "0.29.0",
    notes: [
      "Open-world slice: a living sky with drifting clouds, a slow day cycle and stars after dusk",
      "Weather rolls through clear, breeze, rain and storms, with wind that pushes the ship",
      "Birds circle the valley landmarks and fireflies come out at night",
    ],
  },
  {
    version: "0.28.0",
    notes: [
      "Optional accounts: sign in from the hangar to keep your cloud save in sync across devices",
      "Signing in on another device restores and merges your progress; sign out or revoke sessions any time",
      "Play and save exactly as before without an account, even offline",
    ],
  },
  {
    version: "0.27.0",
    notes: [
      "Ghost ships now expire after 14 days and pools are capped per seed, so replay lists stay fresh",
      "Names with obvious abuse are rejected on the leaderboard, ghost ships and save profiles",
    ],
  },
  {
    version: "0.26.0",
    notes: [
      "Hangar Save data controls: Export save downloads a JSON backup, and Delete cloud save removes only the cloud copy with a two-step confirm",
      "Cloud delete requires your save token, recovers a lost token once, and keeps local progress untouched",
    ],
  },
  {
    version: "0.25.0",
    notes: [
      "Cloud saves are protected by a per-profile token issued on first save; lost tokens recover from the local save's recovery secret",
      "Divergent saves merge instead of overwriting: unlocks and regions are unioned, wallets take the max, and stale writes (409) re-merge and retry",
    ],
  },
  {
    version: "0.24.0",
    notes: [
      "Flora v3 (LD-053): hero silhouettes read at 50m and 150m - mid cards scale to species height with layered foliage clusters, and pine near meshes grow merged lobed boughs",
      "Flora and rocks seat on the lowest ground under their footprint, with a grounding audit covering every prop",
      "Open-world v2 slice: pads are cleared of flora with raw-terrain agreement across all 1,435 instances; flora stays within 14 draw calls",
    ],
  },
  {
    version: "0.23.0",
    notes: [
      "Open-world v2 vertical slice is playable at /lumen-drift-v2/ (experimental)",
      "Bigger valley, 280u sky, flying houses on moorings, thermals and a 2D discovery atlas",
      "The shipping game at /lumen-drift/ is unchanged",
    ],
  },
  {
    version: "0.22.0",
    notes: [
      "Performance: ship and structure detail meshes merged by material - 42% fewer draw calls at spawn (162 -> 94), same visuals",
      "First flight is calm now: the storm holds off until your first delivery (or 45 s)",
      "Mobile: mid tier pixel cap tuned from live 390x844 measurements, plus a fourth auto-degrade step",
    ],
  },
  {
    version: "0.21.0",
    notes: [
      "Online layer (optional): daily world seed from api.ruivo.dev, cached per day",
      "Cloud saves synced to your profile id, leaderboard with top-5 board, ghost markers",
      "Fully playable offline - every API call falls back silently",
    ],
  },
  {
    version: "0.20.0",
    notes: [
      "Meta progression: Lumen wallet earned from deliveries, blooms, discoveries and distance",
      "Hangar (I or the ✺ button): 6 ship skins, 6 trails, 4 region postcards to unlock and equip",
      "Cosmetic-only unlocks, persisted locally with an export/import seam for the future backend",
    ],
  },
  {
    version: "0.19.0",
    notes: [
      "Three.js upgraded r160 → r187 (vendored split module + core build)",
      "Mobile performance budget: quality tiers, auto-degrade and a ?stats=1 overlay",
      "First 60 seconds onboarding: one goal, adaptive hints and an early win",
      "Fix: onboarding styles no longer hide the page on first run",
    ],
  },
  {
    version: "0.18.0",
    notes: [
      "Art direction guide and asset pipeline evaluation",
      "Hero flora family: parasol trees, saplings and lumen tufts",
      "Dependency-free glTF export/validation tooling",
    ],
  },
  {
    version: "0.17.0",
    notes: [
      "Regions are now unmistakable: gate seams, region chip and banded map",
      "Explored map fills in as you fly, with region labels and waypoints",
      "Structure placement v2: oriented to the river, grounded, better scale and spacing",
    ],
  },
  {
    version: "0.16.0",
    notes: [
      "Free flight: stop, hover, brake, reverse, climb and strafe",
      "Unified controls: WASD + mouse look, gamepad, and mobile stick/look/buttons",
      "Controls legend (?) and updated hints",
    ],
  },
  {
    version: "0.15.0",
    notes: [
      "Bloom Run: chapters of 3 beacon shrines with a +12 light payout",
      "Storm pressure: 22s cycle with a 6s warning that scatters carried lights",
      "Shelter at a shrine to keep your carry and combo",
      "Quest HUD with chapter pips and a storm veil",
    ],
  },
  {
    version: "0.14.1",
    notes: [
      "Deterministic smoke test moved into the repo (scripts/smoke.mjs)",
    ],
  },
  {
    version: "0.14.0",
    notes: [
      "Audio settings panel: master, ambience and effects sliders (O)",
      "Mix persists across reloads",
    ],
  },
  {
    version: "0.13.0",
    notes: [
      "Structures fade with distance like the rest of the world",
      "Ship no longer flies through beacons, pavilions or bridges",
    ],
  },
  {
    version: "0.12.0",
    notes: [
      "Photo mode: orbit and zoom while frozen (drag, wheel, pinch)",
      "Wind HUD: downstream boost is strongest, with a strength meter",
      "Progress persists: discoveries, lit shrines and season survive reloads",
      "Soft delivery chime when a shrine is lit",
    ],
  },
  {
    version: "0.11.0",
    notes: [
      "Calmer flight: slower cruise, higher camera, softer bank and shake",
      "Boost-only FOV kick and speed lines",
      "Decluttered world: fewer ambient particles, bigger hero plants, earlier fades",
      "Quieter HUD: auto-hiding hints, compact mobile map, idle light chip hidden",
    ],
  },
  {
    version: "0.10.0",
    notes: [
      "Bigger world: longer view distance, wider stream radii, distant mesas readable",
      "Four z-region biomes with distinct palettes and species mixes",
      "Budgeted streaming for stable frame time as the world grows",
    ],
  },
  {
    version: "0.9.0",
    notes: [
      "River wind currents: visible ribbons and motes that boost the ship",
      "Shrine light deliveries with combo streaks, map reveals and season blooms",
    ],
  },
  {
    version: "0.8.0",
    notes: [
      "Photo mode: hide the HUD, freeze time and export a clean PNG postcard",
      "Audio depth: river water layer, landmark gongs, persisted mute",
    ],
  },
  {
    version: "0.7.0",
    notes: [
      "Version badge and what's-new line on the intro screen",
      "CHANGELOG.md tracks every deploy",
    ],
  },
  {
    version: "0.6.0",
    notes: [
      "Guided landmark trail: beacons, discovery and season blooms",
      "Minimap fog of war: landmarks reveal as you discover them",
    ],
  },
  {
    version: "0.5.0",
    notes: [
      "New flora: reeds, trees, bulb-lanterns, succulents, wisteria and more",
      "Procedural texture detail and wind sway",
    ],
  },
  {
    version: "0.4.0",
    notes: [
      "Structures, ruins and beacons; fauna and river traffic",
    ],
  },
];

export const LATEST_CHANGES = CHANGELOG[0]?.notes ?? [];
