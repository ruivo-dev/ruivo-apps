// KAGAMI hub NPCs and services (WS-4, KG-019; retired in KG-054).
//
// KAGAMI 3.0 has no walking hub, no NPCs and no quests: the Shrine is a menu
// (Gate / Mirror / Altar) and Kiku only speaks in the cold open. The exports
// stay as empty structures so older labs and save code import safely.

export const HUB_NPCS = [];

export const HUB_SERVICES = {};

export const NPC_BY_ID = {};

export const NPC_QUESTS = {};

// The companion is not a hub service: she follows the player.
export const COMPANION = {
  id: 'kiku', name: 'Kiku', portrait: 'kiku',
  follows: false, barks: [],
};
