// KAGAMI hub NPCs and services (WS-4, KG-019).
// Placement is consumed by rooms/hub.js; dialogue ids by dialogue.js;
// services by systems/progress.js through the shrine sink ids in loot.js.
import { QUEST_HOOKS } from './dialogue.js';

export const HUB_NPCS = [
  {
    id: 'nagi', name: 'Nagi', role: 'Mirror-smith', room: 'shrine_hub', at: [8, 8], layer: 'living',
    portrait: 'nagi', service: 'charm-forge', dialogue: 'forge_intro',
    repeatDialogue: 'forge_socket', quest: 'forged_memory',
    text: 'Sockets shards into charms. Two charms that argue make a better one.',
  },
  {
    id: 'suzu', name: 'Suzu', role: 'Altar Keeper', room: 'shrine_hub', at: [17, 8], layer: 'living',
    portrait: 'suzu', service: 'altar', dialogue: 'altar_intro',
    repeatDialogue: 'altar_upgrade', quest: 'shrine_restoration',
    text: 'Spends petals on permanent shrine upgrades. Keeps every story flag.',
  },
  {
    id: 'enji', name: 'Enji', role: 'Gallery Monk', room: 'shrine_hub', at: [13, 11], layer: 'living',
    portrait: 'enji', service: 'gallery', dialogue: 'gallery_intro',
    repeatDialogue: 'gallery_bosses', quest: 'unfinished_portrait',
    text: 'Shows boss memories. The mirror remembers fights better than you do.',
  },
  {
    id: 'kiku', name: 'Kiku', role: 'Consultant (self-appointed)', room: 'shrine_hub', at: [13, 9], layer: 'living',
    portrait: 'kiku', service: null, dialogue: 'kiku_hub', repeatDialogue: 'kiku_hub',
    quest: null,
    text: 'Floats. Complains. Knows more than she says.',
  },
];

export const HUB_SERVICES = {
  'charm-forge': { id: 'charm-forge', npc: 'nagi', needsSink: 'charm-forge', text: 'Equip charms, socket shards, raise tiers.' },
  altar: { id: 'altar', npc: 'suzu', needsSink: null, text: 'Spend petals on permanent upgrades; save progress.' },
  gallery: { id: 'gallery', npc: 'enji', needsSink: 'boss-gallery', text: 'Browse defeated boss memories.' },
};

export const NPC_BY_ID = Object.fromEntries(HUB_NPCS.map((n) => [n.id, n]));

export const NPC_QUESTS = Object.fromEntries(
  HUB_NPCS.filter((n) => n.quest).map((n) => [n.id, QUEST_HOOKS[n.quest]]),
);

// The companion is not a hub service: she follows the player.
export const COMPANION = {
  id: 'kiku', name: 'Kiku', portrait: 'kiku',
  follows: true, barks: ['on_flip', 'on_parry', 'low_hp', 'on_death', 'boss', 'secret'],
};
