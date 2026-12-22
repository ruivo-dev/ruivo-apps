// KAGAMI boss roster and arena briefs (WS-4, KG-020).
// Data plus one-page design briefs. combat/boss.js reads the structured
// fields; the content lab renders phases, moves and arena overlays.
import { BOSS_DROPS } from './loot.js';

export const BOSS_ORDER = ['bell_widow', 'ink_crane', 'mirror_thief', 'paper_moon'];

// Overlay kinds are arena vocabulary, not render instructions:
// hazard = hurts, safe = opens up, wall = blocks, paint = floor state, mirror = seam.
export const ARENA_OVERLAY_KINDS = ['hazard', 'safe', 'wall', 'paint', 'mirror'];

export const BOSSES = {
  bell_widow: {
    id: 'bell_widow', name: 'The Bell Widow', title: 'Bronze in Mourning',
    region: 'shrine', order: 1, arena: 'bell_widow_arena',
    hp: 420, posture: 120, phases: 2,
    fantasy: 'A temple bell wearing a mourning kimono, ringing for funerals it has not had yet.',
    teaches: 'Parry rhythm and sound tells',
    silhouette: 'a bell the size of a woman, sleeves like two hanging curtains, a bronze mouth where a face should be',
    moves: [
      { id: 'toll-slam', name: 'Toll Slam', kind: 'aoe', startup: 30, active: 6, recovery: 24, dmg: 12, posture: 14, range: 40, tell: 'bell', punish: 24, phases: [1, 2], text: 'She leans back and rings once. The ring is the hitbox.' },
      { id: 'sleeve-sweep', name: 'Sleeve Sweep', kind: 'melee', startup: 22, active: 5, recovery: 18, dmg: 9, posture: 8, range: 34, tell: 'glint', punish: 16, phases: [1, 2], text: 'A wide, low sweep. Jump or parry; blocking breaks posture.' },
      { id: 'bronze-drop', name: 'Bronze Drop', kind: 'aoe', startup: 36, active: 8, recovery: 28, dmg: 14, posture: 16, range: 24, tell: 'shadow', punish: 20, phases: [2], text: 'She rises offscreen and falls on your last position. Move after the shadow tightens.' },
      { id: 'widows-ring', name: 'Widow\'s Ring', kind: 'aoe', startup: 20, active: 10, recovery: 26, dmg: 0, posture: 0, range: 56, tell: 'bell', punish: 10, phases: [2], status: 'stun', text: 'A ring that stuns. Parry it and the whole arena rings back.' },
      { id: 'mourning-fold', name: 'Mourning Fold', kind: 'grab', startup: 28, active: 6, recovery: 30, dmg: 16, posture: 0, range: 20, tell: 'glint', punish: 26, phases: [2], text: 'The kimono opens like a door. Dash out, never block.' },
    ],
    rhythm: { beats: [1, 0.5, 0.5], rule: 'Parry the second ring, never the first.', windowFrames: 10 },
    phasesData: [
      { id: 1, name: 'Vespers', untilHp: 0.66, unlock: ['toll-slam', 'sleeve-sweep'], arenaState: 0, shift: 'The bell cracks down its mouth. The floor starts to ring.' },
      { id: 2, name: 'Dirge', untilHp: 0.33, unlock: ['bronze-drop', 'widows-ring'], arenaState: 1, shift: 'The sleeves come off. She is smaller and much faster.' },
      { id: 3, name: 'Requiem', untilHp: 0, unlock: ['mourning-fold', 'toll-slam', 'bronze-drop'], arenaState: 2, shift: 'The bell splits. Every ring from now on is the last one.' },
    ],
    telegraphLanguage: {
      tell: 'bronze ring + a one-frame moon-silver glint at the bell mouth',
      glint: 'the glint is always on the second ring, never the first',
      sound: 'bell cue, low, with the third partial left ringing',
      colour: 'gold2 on ink1, no red until the grab',
      rule: 'Every attack starts on a ring. Count the rings, not the animation.',
    },
    arenaStates: [
      { phase: 1, name: 'Intact Bell', overlay: [{ rect: [10, 5, 4, 4], kind: 'paint', layer: 'both', note: 'central dais' }] },
      { phase: 2, name: 'Cracked Bell', overlay: [
        { rect: [6, 6, 2, 6], kind: 'hazard', layer: 'both', note: 'ringing floor cracks' },
        { rect: [16, 6, 2, 6], kind: 'hazard', layer: 'both', note: 'ringing floor cracks' },
        { rect: [10, 5, 4, 4], kind: 'safe', layer: 'both', note: 'the dais is quiet' },
      ] },
    ],
    arenaBrief: {
      size: '24 × 18 tiles, wide, four corner pillars',
      keyFeatures: ['central bell dais', 'four pillars that break line of sight', 'a north door that opens only after the fight'],
      hazardZones: ['cracked floor in phase 2', 'the bell ring itself'],
      safeZones: ['the dais', 'behind the pillars during the toll'],
      cameraNotes: 'Keep the bell and both sleeves in frame; the grab tell is a red glint at the hem.',
    },
    rewards: BOSS_DROPS.bell_widow,
    brief: `# The Bell Widow

**Fantasy.** A bronze temple bell in a mourning kimono. She rings for funerals she has not had yet and resents every interruption. She is not evil. She is on duty.

**Teaches.** Parry rhythm and sound tells. She is the first boss, so her tells are generous and her punish windows are real.

**Arena.** \`bell_widow_arena\`, 24 × 18. A central dais, four corner pillars, a cracked floor in phase 2. The bell is both the tell and the hitbox.

**Phase 1, Vespers (100-65%).** Toll Slam and Sleeve Sweep. Every attack starts with a ring. The first ring is a feint; the second ring is the strike. Parry the second, dodge the first.

**Phase 2, Dirge (65-0%).** She sheds her sleeves and adds Bronze Drop, Widow's Ring and Mourning Fold. The floor cracks, so the safe zone shrinks to the dais. The grab has no parry window: dash only.

**Telegraph language.** Bronze ring, then a one-frame moon-silver glint at the mouth. Gold on ink, never red except the grab. Sound is the primary channel; the visual is support for deaf players and must carry the same information.

**Punish.** After each combo's third toll she recovers for 24 frames. That is the window. Greed past it and she rings from inside the punish.

**Rewards.** Bell Echo charm, a bell shard, 150 petals, the Widow memory for the gallery, and the bell fragment key.

**Story.** The Widow guards the first shard of the moon. She is not the villain; she is the first thing the shrine made to keep the moon's memory safe, and she has been ringing alone for a very long time.`,
  },

  ink_crane: {
    id: 'ink_crane', name: 'The Ink Crane', title: 'The Painted Sky',
    region: 'bamboo', order: 2, arena: 'ink_crane_arena',
    hp: 560, posture: 160, phases: 2,
    fantasy: 'A calligraphy crane that paints the arena as it fights. The floor is its canvas and its weapon.',
    teaches: 'Read the brush, flip the painting',
    silhouette: 'a long-necked brush stroke with crane legs, wings that end in wet brush tips, a beak like a pen nib',
    moves: [
      { id: 'brush-sweep', name: 'Brush Sweep', kind: 'melee', startup: 24, active: 6, recovery: 18, dmg: 10, posture: 10, range: 42, tell: 'ink', punish: 18, phases: [1, 2], paint: 'line', text: 'A wide stroke. It leaves a wet line that is hazard in the living world.' },
      { id: 'ink-wave', name: 'Ink Wave', kind: 'projectile', startup: 28, active: 4, recovery: 20, dmg: 8, posture: 4, range: 110, tell: 'ink', punish: 20, phases: [1, 2], projectile: 'ink-wave', paint: 'wave', text: 'A wave of ink across the floor. Flip and it becomes dry ground.' },
      { id: 'crane-peck', name: 'Crane Peck', kind: 'dash', startup: 18, active: 4, recovery: 14, dmg: 7, posture: 6, range: 60, tell: 'glint', punish: 14, phases: [1, 2], paint: 'dot', text: 'A fast poke. The beak leaves a dot you should not stand on.' },
      { id: 'feather-rain', name: 'Feather Rain', kind: 'aoe', startup: 34, active: 10, recovery: 26, dmg: 6, posture: 3, range: 80, tell: 'petals', punish: 22, phases: [2], paint: 'rain', text: 'Painted feathers fall. Each one marks a tile a beat before it lands.' },
      { id: 'painting-flip', name: 'Painting Flip', kind: 'arena', startup: 40, active: 2, recovery: 30, dmg: 0, posture: 0, range: 0, tell: 'ink', punish: 12, phases: [2], paint: 'flip', text: 'It turns the painting over. The arena swaps to the other composition; so should you.' },
    ],
    painting: {
      states: ['wash', 'crane', 'moon'],
      rule: 'Wet ink hurts in the living world and is dry in the reflection. Dry ink is the reverse.',
      flipRule: 'Flipping mid-fight reinterprets the current painting: hazard and safe swap.',
      tell: 'The brush tip glows before every stroke. The colour of the glow is the next painting.',
    },
    phasesData: [
      { id: 1, name: 'Underpainting', untilHp: 0.66, unlock: ['brush-sweep', 'ink-wave', 'crane-peck'], arenaState: 0, shift: 'The crane finishes its first sketch and steps back to admire it.' },
      { id: 2, name: 'Finished Work', untilHp: 0.33, unlock: ['feather-rain', 'painting-flip'], arenaState: 1, shift: 'It signs the floor. The painting starts moving on its own.' },
      { id: 3, name: 'Signed in Blood', untilHp: 0, unlock: ['feather-rain', 'ink-wave', 'brush-sweep'], arenaState: 2, shift: 'The red seal dries. The brush stops pretending to be a bird.' },
    ],
    telegraphLanguage: {
      tell: 'brush tip glow, then a wet ink bloom from the striking edge',
      glint: 'a nib-flash before the peck',
      sound: 'paper drag for strokes, a low wet thump for waves',
      colour: 'indigo2 on moon0; the moon composition adds gold2',
      rule: 'Never read the crane; read the painting. The bird is decoration with a hitbox.',
    },
    arenaStates: [
      { phase: 1, name: 'Underpainting', overlay: [{ rect: [10, 8, 6, 4], kind: 'paint', layer: 'both', note: 'wind wash: the brush\'s first mark' }] },
      { phase: 2, name: 'Finished Work', overlay: [
        { rect: [5, 5, 16, 2], kind: 'paint', layer: 'living', note: 'wet ink line (hazard living)' },
        { rect: [5, 5, 16, 2], kind: 'safe', layer: 'reflection', note: 'dry in reflection' },
        { rect: [5, 13, 16, 2], kind: 'safe', layer: 'living', note: 'dry ink' },
        { rect: [5, 13, 16, 2], kind: 'paint', layer: 'reflection', note: 'wet in reflection' },
        { rect: [10, 8, 6, 4], kind: 'hazard', layer: 'both', note: 'the signature: always hurts' },
      ] },
    ],
    arenaBrief: {
      size: '26 × 20 tiles, a scroll with a wind wash at its centre',
      keyFeatures: ['ground is one continuous painted scroll', 'void border in two strips (the scroll edge)', 'four corner brush racks'],
      hazardZones: ['wet ink lines', 'the central signature in phase 2'],
      safeZones: ['dry ink', 'the scroll edge during the flip'],
      cameraNotes: 'Pull back during Painting Flip so both compositions read; never hide the brush tip.',
    },
    rewards: BOSS_DROPS.ink_crane,
    brief: `# The Ink Crane

**Fantasy.** A calligraphy crane that paints the arena while it fights. It is not angry. It is composing, and you are standing on the paper.

**Teaches.** Read the brush, flip the painting. This is the boss that makes the Flip a defensive verb instead of a traversal one.

**Arena.** \`ink_crane_arena\`, 26 × 20, a scroll-shaped arena with a wind wash at its centre. Wet ink lines are hazard in the living world and dry in the reflection; dry ink is the reverse. The centre signature always hurts.

**Phase 1, Underpainting (100-50%).** Brush Sweep, Ink Wave, Crane Peck. Every stroke stays on the floor. The lesson is to fight on the dry parts and let the painting accumulate.

**Phase 2, Finished Work (50-0%).** Feather Rain and Painting Flip. The crane turns the painting over, swapping hazard and safe across the arena. Flip with it or lose the floor. Feather Rain marks each tile a beat before impact.

**Telegraph language.** The brush tip glows before every stroke; the glow colour names the next painting. Wet bloom at the striking edge. Sound: paper drag for strokes, a wet thump for waves.

**Punish.** After a full painting sequence the crane bows for 22 frames. It also drops posture fast when parried mid-stroke.

**Rewards.** Foxfire Wick charm, a wind shard, 180 petals, the crane memory and the brush key.

**Story.** The crane was a gift from a calligrapher to the shrine, and it has been finishing the same painting ever since. The moon shard is in the inkpot. Kiku is unusually quiet about the inkpot.`,
  },

  mirror_thief: {
    id: 'mirror_thief', name: 'The Mirror Thief', title: 'Hina, Mirrored',
    region: 'inkwell', order: 3, arena: 'mirror_thief_arena',
    hp: 640, posture: 200, phases: 3,
    fantasy: 'A silhouette wearing Hina\'s face, fighting with Hina\'s own moveset. She is what the last cycle left behind.',
    teaches: 'Your own moveset, mirrored',
    silhouette: 'Hina\'s exact silhouette with a cracked mask, no fox, a mirror where her shadow should be',
    mirror: {
      mirrorsPlayerMoveset: true,
      flipsWithPlayer: true,
      copiedVerbs: ['light1', 'light2', 'light3', 'light4', 'heavy', 'dash', 'parry', 'flip'],
      rule: 'She has the player\'s frame data, one frame later on the wind-up and one frame earlier on the active.',
      flipRule: 'When the player flips, she flips. The arena seam swaps with both of you.',
      tell: 'Her tell is your tell, delayed by one frame. Read your own hands.',
      fairness: 'She never uses a verb the player has not used this fight. Each phase adds one stolen verb.',
    },
    moves: [
      { id: 'mirror-light', name: 'Mirror Light', kind: 'melee', startup: 4, active: 3, recovery: 6, dmg: 3, posture: 3, range: 18, tell: 'glint', punish: 6, phases: [1, 2, 3], copies: 'light1', text: 'The first light of your own chain.' },
      { id: 'mirror-chain', name: 'Mirror Chain', kind: 'melee', startup: 3, active: 3, recovery: 7, dmg: 4, posture: 4, range: 20, tell: 'glint', punish: 7, phases: [1, 2, 3], copies: 'light2-4', text: 'The rest of your chain, ending in the same launch finisher.' },
      { id: 'mirror-heavy', name: 'Mirror Heavy', kind: 'melee', startup: 9, active: 4, recovery: 12, dmg: 8, posture: 10, range: 24, tell: 'glint', punish: 12, phases: [2, 3], copies: 'heavy', text: 'Your guard break. Blocking is not the answer; it never was.' },
      { id: 'mirror-dash', name: 'Mirror Dash', kind: 'dash', startup: 2, active: 8, recovery: 5, dmg: 0, posture: 0, range: 48, tell: 'petals', punish: 5, phases: [2, 3], copies: 'dash', text: 'Your i-frames. She uses them the way you do: to leave.' },
      { id: 'mirror-parry', name: 'Mirror Parry', kind: 'stance', startup: 1, active: 10, recovery: 10, dmg: 0, posture: 0, range: 10, tell: 'bell', punish: 10, phases: [2, 3], copies: 'parry', text: 'If you attack into it, she gets your perfect parry for free.' },
      { id: 'mirror-flip', name: 'Mirror Flip', kind: 'arena', startup: 4, active: 2, recovery: 6, dmg: 0, posture: 0, range: 0, tell: 'fracture', punish: 0, phases: [2, 3], copies: 'flip', text: 'She follows you across the seam. The room flips with both of you.' },
      { id: 'mirror-bloom', name: 'Mirror Bloom', kind: 'ultimate', startup: 30, active: 8, recovery: 20, dmg: 18, posture: 20, range: 70, tell: 'moon', punish: 18, phases: [3], copies: 'ultimate', text: 'Your ultimate, cut-in and all. The portrait strip is her mask, not your face.' },
    ],
    phasesData: [
      { id: 1, name: 'The Greeting', untilHp: 0.66, unlock: ['mirror-light', 'mirror-chain'], arenaState: 0, shift: 'She bows with your exact timing. It is worse than a taunt.' },
      { id: 2, name: 'The Argument', untilHp: 0.33, unlock: ['mirror-heavy', 'mirror-dash', 'mirror-parry', 'mirror-flip'], arenaState: 1, shift: 'She stops bowing. The seam in the arena lights up.' },
      { id: 3, name: 'The Answer', untilHp: 0, unlock: ['mirror-bloom'], arenaState: 2, shift: 'Both of you are at full Luster. Only one of you is surprised.' },
    ],
    telegraphLanguage: {
      tell: 'your own tell, one frame late',
      glint: 'the mask catches light where your eyes would',
      sound: 'your own cue, pitched down a fourth',
      colour: 'foxfire where you would have vermilion',
      rule: 'Do not read her animation. Read yours, then subtract a frame.',
    },
    arenaStates: [
      { phase: 1, name: 'Split Floor', overlay: [{ rect: [10, 0, 4, 20], kind: 'mirror', layer: 'both', note: 'the seam' }] },
      { phase: 2, name: 'Lit Seam', overlay: [
        { rect: [10, 0, 4, 20], kind: 'hazard', layer: 'living', note: 'seam cuts in the living world' },
        { rect: [10, 0, 4, 20], kind: 'safe', layer: 'reflection', note: 'seam is a walkway in the reflection' },
      ] },
      { phase: 3, name: 'Both Ways', overlay: [
        { rect: [10, 0, 4, 20], kind: 'mirror', layer: 'both', note: 'seam swaps with each flip' },
        { rect: [2, 8, 2, 4], kind: 'wall', layer: 'reflection', note: 'pillars invert' },
        { rect: [20, 8, 2, 4], kind: 'wall', layer: 'living', note: 'pillars invert' },
      ] },
    ],
    arenaBrief: {
      size: '24 × 20 tiles, symmetrical about a central seam',
      keyFeatures: ['mirror walls down both sides', 'a central seam: chasm living, walkway reflection', 'two pillar pairs that invert in phase 3'],
      hazardZones: ['the seam in phase 2', 'whichever floor she is not on'],
      safeZones: ['the side she just left', 'the seam in the reflection'],
      cameraNotes: 'Frame both fighters symmetrically. When she flips, the camera should not cut; the room should turn under it.',
    },
    rewards: BOSS_DROPS.mirror_thief,
    brief: `# The Mirror Thief

**Fantasy.** A silhouette wearing Hina's face. She fights with Hina's own moveset and flips when Hina flips. She is what the last cycle left behind, and she remembers winning nothing.

**Teaches.** Your own moveset, mirrored. This fight is a conversation with your habits.

**Mirror rule.** She copies the player's verbs: the four-hit light chain, heavy, dash, parry, flip, and in phase 3 the ultimate. She uses the player's frame data, one frame later on the wind-up and one frame earlier on the active. She never uses a verb the player has not used this fight. When the player flips, she flips; the arena seam swaps for both.

**Arena.** \`mirror_thief_arena\`, 24 × 20, symmetrical about a central seam. Living: the seam is a chasm. Reflection: the seam is a walkway. Mirror walls down both sides. In phase 3 the pillar pairs invert between layers.

**Phase 1, The Greeting (100-66%).** Only the light chain. She parries nothing yet. Learn how your own combo looks from the outside.

**Phase 2, The Argument (66-33%).** Heavy, dash and parry join. Attacking into her parry gives her the perfect-parry reward. The seam lights up: standing on the wrong side cuts you.

**Phase 3, The Answer (33-0%).** Mirror Bloom. Both fighters are at full Luster. Her cut-in portrait is your mask, not your face.

**Telegraph language.** Your own tell, delayed one frame. Your own cue, pitched down a fourth. Foxfire where you have vermilion. Do not read her animation; read yours and subtract a frame.

**Rewards.** Mirror Bloom charm, a moon shard, 220 petals, her memory and the thief mask.

**Story.** She knows Hina's name before Hina says it. She is Hina from the last cycle, who failed. She does not want revenge. She wants someone to finish it.`,
  },

  paper_moon: {
    id: 'paper_moon', name: 'The Paper Moon', title: 'The Stolen Moon, Folded',
    region: 'sanctum', order: 4, arena: 'paper_moon_arena',
    hp: 900, posture: 260, phases: 3,
    fantasy: 'The stolen moon, folded out of paper and hiding inside its own reflection. Vain, wounded, and enormous.',
    teaches: 'Everything; phases unfold the arena',
    silhouette: 'a moon disc of layered paper, a face like a woodblock print, sleeves of folded screen panels',
    arenaUnfold: true,
    moves: [
      { id: 'paper-crescent', name: 'Paper Crescent', kind: 'projectile', startup: 22, active: 4, recovery: 16, dmg: 8, posture: 4, range: 120, tell: 'moon', punish: 16, phases: [1, 2, 3], projectile: 'paper-crescent', text: 'A crescent of paper that curves back. It is not a boomerang. It is a papercut with a memory.' },
      { id: 'fold-wall', name: 'Fold Wall', kind: 'arena', startup: 30, active: 8, recovery: 22, dmg: 0, posture: 0, range: 0, tell: 'paper', punish: 22, phases: [1, 2, 3], text: 'A screen panel folds across the arena, cutting it in two.' },
      { id: 'moonfall', name: 'Moonfall', kind: 'aoe', startup: 38, active: 8, recovery: 26, dmg: 14, posture: 12, range: 46, tell: 'moon', punish: 24, phases: [2, 3], text: 'She drops her full weight in a circle. The shadow is the tell.' },
      { id: 'origami-storm', name: 'Origami Storm', kind: 'aoe', startup: 24, active: 16, recovery: 24, dmg: 5, posture: 2, range: 90, tell: 'paper', punish: 18, phases: [2, 3], text: 'A storm of folded cranes. Each one lands on a marked tile.' },
      { id: 'full-moon', name: 'Full Moon', kind: 'beam', startup: 42, active: 12, recovery: 30, dmg: 20, posture: 20, range: 140, tell: 'moon', punish: 28, phases: [3], text: 'A slow beam sweep. It turns the arena into a clock face; move with the hand, not against it.' },
      { id: 'paper-tide', name: 'Paper Tide', kind: 'arena', startup: 20, active: 20, recovery: 18, dmg: 4, posture: 0, range: 0, tell: 'paper', punish: 12, phases: [3], text: 'The folding floor rises in a tide. High ground is temporary and always honest.' },
    ],
    phasesData: [
      { id: 1, name: 'Closed Screen', untilHp: 0.66, unlock: ['paper-crescent', 'fold-wall'], arenaState: 0, shift: 'The arena is a closed folding screen. She is small inside it.' },
      { id: 2, name: 'Half Unfolded', untilHp: 0.33, unlock: ['moonfall', 'origami-storm'], arenaState: 1, shift: 'Two panels open. The floor doubles and so does she.' },
      { id: 3, name: 'Full Moon', untilHp: 0, unlock: ['full-moon', 'paper-tide'], arenaState: 2, shift: 'The screen lies flat. There is nowhere left to hide, for either of you.' },
    ],
    telegraphLanguage: {
      tell: 'paper rustle + a moon-silver line where the fold will fall',
      glint: 'the print face blinks two frames before a beam',
      sound: 'paper for folds, a low gong for the moon, a thin chime for crescents',
      colour: 'moon3 for beams, sakura1 for paper cuts, gold2 for the final phase',
      rule: 'The arena is the telegraph. When a panel moves, the safe tile is the one it uncovers.',
    },
    arenaStates: [
      { phase: 1, name: 'Closed Screen', overlay: [
        { rect: [4, 3, 18, 16], kind: 'wall', layer: 'both', note: 'closed panels: only the inner square is floor' },
        { rect: [9, 8, 8, 6], kind: 'safe', layer: 'both', note: 'the only open floor' },
      ] },
      { phase: 2, name: 'Half Unfolded', overlay: [
        { rect: [4, 3, 18, 6], kind: 'safe', layer: 'both', note: 'upper panels open' },
        { rect: [4, 13, 18, 6], kind: 'safe', layer: 'both', note: 'lower panels open' },
        { rect: [1, 10, 3, 2], kind: 'hazard', layer: 'living', note: 'side gaps stay void in the living world' },
        { rect: [1, 10, 3, 2], kind: 'safe', layer: 'reflection', note: 'bridges in the reflection' },
      ] },
      { phase: 3, name: 'Full Moon', overlay: [
        { rect: [2, 2, 22, 18], kind: 'safe', layer: 'both', note: 'whole floor open' },
        { rect: [11, 9, 4, 4], kind: 'hazard', layer: 'both', note: 'moon core: the beam origin' },
      ] },
    ],
    arenaBrief: {
      size: '26 × 22 tiles, a folding screen that opens in three stages',
      keyFeatures: ['folding-screen walls on all sides', 'central moon core', 'side gaps that are void living and bridges reflection'],
      hazardZones: ['moon core beam', 'fold lines as panels fall', 'paper tide in phase 3'],
      safeZones: ['newly opened panels', 'the reflection side of a gap'],
      cameraNotes: 'Punch out as each panel opens so the new floor is visible; the moon core must never leave frame.',
    },
    rewards: BOSS_DROPS.paper_moon,
    brief: `# The Paper Moon

**Fantasy.** The stolen moon, folded from paper and hiding inside her own reflection. Vain, wounded, enormous. She is a character, not a place, and she has been dreading this conversation.

**Teaches.** Everything. The final exam: parry, flip, talisman choice and arena reading at once.

**Arena.** \`paper_moon_arena\`, 26 × 22, a folding screen that opens in three stages. Phase 1 is a closed box. Phase 2 opens the upper and lower panels. Phase 3 lies flat. The arena is the telegraph: when a panel moves, the tile it uncovers is safe.

**Phase 1, Closed Screen (100-66%).** Paper Crescent and Fold Wall in a small room. Learn the fold timing while there is nowhere to run.

**Phase 2, Half Unfolded (66-33%).** Moonfall and Origami Storm. The floor doubles; so does her reach. Marked tiles are honest: they land where they mark.

**Phase 3, Full Moon (33-0%).** Full Moon beam and Paper Tide. The beam sweeps like a clock hand. The tide makes high ground temporary. Use everything you have kept.

**Telegraph language.** Paper rustle plus a moon-silver line where the fold will fall. The print face blinks two frames before a beam. Sound: paper for folds, a low gong for the moon, a thin chime for crescents.

**Punish.** She recovers slowly after a full sweep (28 frames) and fast after a fold. Punish the sweep, reposition through the fold.

**Rewards.** Paper Skin charm, a moon shard, 300 petals, her memory and the folded moon key.

**Story.** After the fight the arena is quiet and the final choice is one room away: restore the moon to the sky, or keep the reflection where the spirits live. The hub sky changes with the answer.`,
  },
};

export const BOSS_BY_ID = BOSSES;

export const MINI_BOSSES = {
  lantern_warden: {
    id: 'lantern_warden', name: 'The Lantern Warden', base: 'kasa', region: 'shrine', arena: 'lantern_well',
    hpMul: 3.2, postureMul: 2.4, drops: { petals: 80, charm: 'sakura-pact', talisman: 'blossom', shard: 'sakura' },
    moves: ['umbrella-bash', 'spin-guard', 'feather-fan'],
    text: 'An old Kasa that has been tending the well since before the shrine had a name. Fights like a door closing.',
  },
  koi_ascendant: {
    id: 'koi_ascendant', name: 'The Koi Ascendant', base: 'koiSpirit', region: 'bamboo', arena: 'crane_perch',
    hpMul: 3.4, postureMul: 2.2, drops: { petals: 80, charm: 'crescent-edge', talisman: 'chain', shard: 'wind' },
    moves: ['circle-glide', 'leap-splash'],
    text: 'A sky koi that has swum all the way up. It does not know it is not a dragon yet.',
  },
  blot_self: {
    id: 'blot_self', name: 'The Blot Self', base: 'inkBlot', region: 'inkwell', arena: 'ink_mirror',
    hpMul: 3.6, postureMul: 2.6, drops: { petals: 80, talisman: 'ward', shard: 'ink' },
    moves: ['ink-grasp', 'blot-splash'],
    text: 'The mirror in the well has been copying the keeper for a hundred years. It is not a good likeness. It is a good fighter.',
  },
};

export const BOSS_REGION_COUNT = BOSS_ORDER.reduce((acc, id) => {
  const r = BOSSES[id].region;
  acc[r] = (acc[r] ?? 0) + 1;
  return acc;
}, {});
