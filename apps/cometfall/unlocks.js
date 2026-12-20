/**
 * unlocks.js - souvenirs: comet skins and milestone achievements.
 *
 * Purely cosmetic. Achievements are booleans in the save; a skin unlocks
 * when its achievement does. Nothing here touches scoring or balance.
 */

export const SKINS = [
  { id: "ember", name: "Lantern", color: 0xffcf8a, unlock: null },
  { id: "azure", name: "Lagoon", color: 0x6fe7ff, unlock: "warden-broken" },
  { id: "rose", name: "Coral", color: 0xff8fb1, unlock: "first-jackpot" },
  { id: "verdant", name: "Kelp", color: 0x8dffb0, unlock: "run-10k" },
  { id: "ivory", name: "Moon", color: 0xfff0c9, unlock: "stage-10" },
];

export const ACHIEVEMENTS = [
  { id: "first-jackpot", name: "Pearl burst", desc: "Trigger a jackpot.", icon: "★" },
  { id: "warden-broken", name: "Eye of the deep", desc: "Break a Leviathan.", icon: "◉" },
  { id: "combo-10", name: "Overdrive", desc: "Reach a ×10 multiplier.", icon: "⚡" },
  { id: "stage-10", name: "Deep diver", desc: "Reach stage 10.", icon: "⇣" },
  { id: "run-10k", name: "Ten thousand", desc: "Score 10,000 in one run.", icon: "✦" },
  { id: "daily-drop", name: "Same tide", desc: "Finish a Daily dive.", icon: "☾" },
];

export const skinById = (id) => SKINS.find((s) => s.id === id) ?? SKINS[0];

export const achievementById = (id) => ACHIEVEMENTS.find((a) => a.id === id) ?? null;

/**
 * Record an achievement (once) and unlock any skin it carries.
 * Returns the achievement when it was new, otherwise null.
 */
export function unlock(save, id) {
  if (save.achievements[id]) return null;
  const achievement = achievementById(id);
  if (!achievement) return null;
  save.achievements[id] = true;
  for (const skin of SKINS) {
    if (skin.unlock === id && !save.skins.unlocked.includes(skin.id)) save.skins.unlocked.push(skin.id);
  }
  return achievement;
}

/** Cycle the selected skin through the unlocked ones. */
export function cycleSkin(save) {
  const unlocked = SKINS.filter((s) => save.skins.unlocked.includes(s.id));
  const index = unlocked.findIndex((s) => s.id === save.skins.selected);
  const next = unlocked[(index + 1) % unlocked.length] ?? SKINS[0];
  save.skins.selected = next.id;
  return next;
}
