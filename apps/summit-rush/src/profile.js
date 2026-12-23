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
    // Every map that needs no level is playable from the first launch.
    unlockedMaps: MAPS.filter((m) => !m.unlockLevel).map((m) => m.id),
    selectedCharacter: CHARACTERS[0].id,
    selectedMap: MAPS[0].id,
    selectedLivery: {},
    daily: { date: null, best: 0 },
    missions: {},
    secrets: {},
    race: {},
    settings: { reducedMotion: false },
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
    // Migration: maps that need no level are always playable, including for
    // profiles saved before a map existed.
    merged.unlockedMaps = Array.isArray(merged.unlockedMaps) ? merged.unlockedMaps : [];
    for (const m of MAPS) {
      if (!m.unlockLevel && !merged.unlockedMaps.includes(m.id)) merged.unlockedMaps.push(m.id);
    }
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
    (run.finished ? 150 : 0) +
    (run.missionXp || 0) +
    (run.secretXp || 0) +
    (run.raceXp || 0);

  p.xp = (p.xp || 0) + xpGained;
  p.runs = (p.runs || 0) + 1;
  p.rings = (p.rings || 0) + (run.rings || 0);
  p.level = levelForXp(p.xp);

  if (run.missions?.length) {
    p.missions = p.missions || {};
    const done = new Set(p.missions[run.mapId] || []);
    for (const id of run.missions) done.add(id);
    p.missions[run.mapId] = [...done];
  }

  // Casual runs (zen) still earn XP but never touch the record book.
  if (!run.casual) {
    const best = p.bestByMap[run.mapId] || { score: 0, distance: 0 };
    best.score = Math.max(best.score || 0, run.score || 0);
    best.distance = Math.max(best.distance || 0, Math.round(run.distance || 0));
    best.rings = Math.max(best.rings || 0, run.rings || 0);
    best.finished = !!best.finished || !!run.finished;
    p.bestByMap[run.mapId] = best;
  }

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

// ------------------------------------------------------------- medals

// Medal score targets scale with the course: distance score plus a share of
// the rings a clean run could collect.
export function medalTargets(map) {
  const len = Math.max(1200, 60 - (map?.finishZ ?? -8600));
  const ringMax = Math.round(len / 330) * 250;
  return {
    bronze: Math.round(len * 0.35 + ringMax * 0.25),
    silver: Math.round(len * 0.6 + ringMax * 0.5),
    gold: Math.round(len * 0.85 + ringMax * 0.8),
  };
}

export function medalFor(map, bestScore = 0) {
  const t = medalTargets(map);
  if (bestScore >= t.gold) return "gold";
  if (bestScore >= t.silver) return "silver";
  if (bestScore >= t.bronze) return "bronze";
  return null;
}

// Three stars per mountain: finish it, chain 8 rings, earn gold.
export function starsFor(map, best = {}) {
  const t = medalTargets(map);
  return [!!best.finished, (best.rings || 0) >= 8, (best.score || 0) >= t.gold];
}

// Total stars earned across every mountain (drives livery unlocks).
export function totalStars(profile) {
  let n = 0;
  for (const m of MAPS) n += starsFor(m, profile?.bestByMap?.[m.id] || {}).filter(Boolean).length;
  return n;
}
