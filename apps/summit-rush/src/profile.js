// Player profile: XP, level, unlocks and selections, persisted locally.
import { CHARACTERS } from "./characters.js";
import { MAPS } from "./maps.js";

const KEY = "summit-rush-profile";

export function defaultProfile() {
  return {
    xp: 0,
    level: 1,
    runs: 0,
    rings: 0,
    bestByMap: {},
    unlockedCharacters: [CHARACTERS[0].id],
    unlockedMaps: [MAPS[0].id],
    selectedCharacter: CHARACTERS[0].id,
    selectedMap: MAPS[0].id,
  };
}

// Cumulative XP needed to REACH a level: L2 300, L3 900, L4 1800, L5 3000...
export function xpForLevel(level) {
  const n = Math.max(0, level - 1);
  return 150 * n * (n + 1);
}

export function levelForXp(xp) {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  return level;
}

export function loadProfile() {
  const base = defaultProfile();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw);
    const merged = { ...base, ...saved };
    // Sanitize selections against the catalogs.
    if (!CHARACTERS.some((c) => c.id === merged.selectedCharacter)) merged.selectedCharacter = base.selectedCharacter;
    if (!MAPS.some((m) => m.id === merged.selectedMap)) merged.selectedMap = base.selectedMap;
    merged.level = levelForXp(merged.xp || 0);
    return merged;
  } catch {
    return base;
  }
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    /* storage unavailable: keep playing with the in-memory profile */
  }
}

export function isCharacterUnlocked(profile, id) {
  return (profile.unlockedCharacters || []).includes(id);
}

export function isMapUnlocked(profile, id) {
  return (profile.unlockedMaps || []).includes(id);
}

// Award a finished run: XP, bests, and any unlocks it triggers.
export function grantRun(profile, run) {
  const p = JSON.parse(JSON.stringify(profile));
  const prevLevel = levelForXp(p.xp || 0);
  const xpGained =
    Math.round((run.distance || 0) / 8) +
    (run.rings || 0) * 20 +
    (run.finished ? 150 : 0);

  p.xp = (p.xp || 0) + xpGained;
  p.runs = (p.runs || 0) + 1;
  p.rings = (p.rings || 0) + (run.rings || 0);
  p.level = levelForXp(p.xp);

  const best = p.bestByMap[run.mapId] || { score: 0, distance: 0 };
  best.score = Math.max(best.score, run.score || 0);
  best.distance = Math.max(best.distance, Math.round(run.distance || 0));
  p.bestByMap[run.mapId] = best;

  const unlocked = [];
  for (const c of CHARACTERS) {
    if (p.level >= (c.unlockLevel || 0) && !p.unlockedCharacters.includes(c.id)) {
      p.unlockedCharacters.push(c.id);
      unlocked.push({ type: "character", id: c.id, name: c.name });
    }
  }
  for (const m of MAPS) {
    if (p.level >= (m.unlockLevel || 0) && !p.unlockedMaps.includes(m.id)) {
      p.unlockedMaps.push(m.id);
      unlocked.push({ type: "map", id: m.id, name: m.name });
    }
  }

  return { profile: p, xpGained, levelUps: p.level - prevLevel, unlocked };
}
