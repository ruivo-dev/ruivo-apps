// Achievements: data-driven milestones checked at the end of a run.
//
// Every definition is data plus one pure check. Checks receive a snapshot
// `{ save, run }`: the persistent save and the summary of the run that just
// ended, so a milestone can be about a lifetime total or about this descent.
// Unlocks are written to save.achievements as { [id]: unlockedAt }.

import { CLASS_LIST } from "./classes.js";
import { loadSave, writeSave } from "./save.js";

const dailyDays = (save) =>
  Object.values(save.daily ?? {}).filter((d) => (d?.runs ?? 0) > 0).length;

export const ACHIEVEMENTS = [
  {
    id: "first-run",
    name: "Into the Dark",
    icon: "⌂",
    desc: "Finish your first run.",
    check: ({ save }) => save.runs >= 1,
  },
  {
    id: "first-boss",
    name: "Sentinel Slayer",
    icon: "☠",
    desc: "Fell your first Sentinel.",
    check: ({ save }) => save.bossKills >= 1,
  },
  {
    id: "floor-5",
    name: "Deep Enough",
    icon: "▽",
    desc: "Reach floor 5.",
    check: ({ save }) => save.bestFloor >= 5,
  },
  {
    id: "floor-10",
    name: "Ten Floors Down",
    icon: "▽",
    desc: "Reach floor 10.",
    check: ({ save }) => save.bestFloor >= 10,
  },
  {
    id: "floor-15",
    name: "The Last Vault",
    icon: "▽",
    desc: "Reach floor 15.",
    check: ({ save }) => save.bestFloor >= 15,
  },
  {
    id: "boss-10",
    name: "Sentinel Hunter",
    icon: "☠",
    desc: "Fell ten Sentinels.",
    check: ({ save }) => save.bossKills >= 10,
  },
  {
    id: "kills-100",
    name: "First Hundred",
    icon: "✦",
    desc: "Slay 100 foes.",
    check: ({ save }) => save.kills >= 100,
  },
  {
    id: "kills-1000",
    name: "Vault Reaper",
    icon: "✦",
    desc: "Slay 1000 foes.",
    check: ({ save }) => save.kills >= 1000,
  },
  {
    id: "all-classes",
    name: "Three Souls",
    icon: "◈",
    desc: "Play every class.",
    check: ({ save }) =>
      CLASS_LIST.every((c) => (save.classPlays?.[c.id] ?? 0) > 0),
  },
  {
    id: "flawless-room",
    name: "Untouched",
    icon: "◇",
    desc: "Clear a fight without taking a hit.",
    check: ({ run }) => (run.noHitRooms ?? 0) >= 1,
  },
  {
    id: "curse-survivor",
    name: "Cursebearer",
    icon: "☠",
    desc: "Bank a run while carrying a curse.",
    check: ({ run }) => (run.curses ?? 0) >= 1,
  },
  {
    id: "daily-run",
    name: "Daily Descent",
    icon: "☀",
    desc: "Finish a Daily Vault.",
    check: ({ run }) => !!run.daily,
  },
  {
    id: "daily-5",
    name: "Ritual",
    icon: "☀",
    desc: "Play five Daily Vaults.",
    check: ({ save }) => dailyDays(save) >= 5,
  },
  {
    id: "gloam-1000",
    name: "Vaultbank",
    icon: "◆",
    desc: "Earn 1000 gloam in total.",
    check: ({ save }) => (save.gloam ?? 0) + (save.spent ?? 0) >= 1000,
  },
  {
    id: "runs-25",
    name: "Regular",
    icon: "↻",
    desc: "Finish 25 runs.",
    check: ({ save }) => save.runs >= 25,
  },
];

// Every definition with its unlock time (or null), for the stats screen.
export function achievementState() {
  const owned = loadSave().achievements ?? {};
  return ACHIEVEMENTS.map((a) => ({ ...a, unlockedAt: owned[a.id] ?? null }));
}

// Checks the run that just ended and persists any new unlocks. Returns the
// freshly unlocked definitions so the caller can toast them.
export function checkAchievements(run = {}) {
  const save = loadSave();
  const owned = save.achievements ?? {};
  const fresh = ACHIEVEMENTS.filter(
    (a) => !owned[a.id] && a.check({ save, run }),
  );
  if (!fresh.length) return [];
  const now = Date.now();
  const next = { ...owned };
  for (const a of fresh) next[a.id] = now;
  writeSave({ achievements: next });
  return fresh;
}
