// DOM HUD, overlays, combo meter and touch affordances.

import { storedMute, LEVEL_UP_EVENT } from "./audio.js";
import { CHARACTERS, characterById } from "./characters.js";
import { MAPS, mapById, mapProgressSummary } from "./maps.js";
import { levelForXp, xpForLevel } from "./profile.js";

const $ = (id) => document.getElementById(id);

const SPEED_MAX = 420; // km/h at which the gauge is full
const TAPE_MAX = 600; // metres covered by the altitude tape
const TAPE_STEP = 10; // metres between tape ticks
const COMBO_WINDOW = 8000; // ms to chain the next ring into the combo
const COMBO_MAX = 5;
const BEST_KEY = "summit-rush-best";
const COURSE_LENGTH = 8660; // metres, used for grading
const RING_TOTAL = 25; // rings in a clean course, used for grading

const STAT_KEYS = [
  ["speed", "Speed"],
  ["glide", "Glide"],
  ["turn", "Turn"],
];

const GRADE_COPY = {
  S: "Summit legend",
  A: "Clean descent",
  B: "Solid line",
  C: "Rough landing",
};

const fmt = (n) => Math.round(n).toLocaleString("en-US");

const hex = (n) => `#${(n >>> 0).toString(16).padStart(6, "0").slice(-6)}`;

// Letter grade for a finished run. S is a near-perfect course, C the floor.
export function gradeFor({ distance = 0, rings = 0, topSpeed = 0 } = {}) {
  const points =
    0.5 * Math.min(1, distance / COURSE_LENGTH) +
    0.35 * Math.min(1, rings / RING_TOTAL) +
    0.15 * Math.min(1, topSpeed / 380);
  if (points >= 0.85) return "S";
  if (points >= 0.6) return "A";
  if (points >= 0.35) return "B";
  return "C";
}

// All XP rules live in profile.js; this only shapes them for display.
function xpProgress(xp) {
  const total = Math.max(0, Math.round(Number(xp) || 0));
  const level = levelForXp(total);
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  const span = Math.max(1, next - base);
  const into = Math.min(span, Math.max(0, total - base));
  return { total, level, base, next, span, into, pct: (into / span) * 100 };
}

// Stat multipliers sit around 1.0; map 0.8..1.2 onto 0..100 so 1.0 is centre.
function statPct(value) {
  return Math.max(4, Math.min(100, ((value - 0.8) / 0.4) * 100));
}

function titleCase(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

// Three-slot star row (filled / empty) for a mountain's achievements.
function starRow(stars = []) {
  const el = document.createElement("span");
  el.className = "stars";
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", `${stars.filter(Boolean).length} of ${stars.length} stars`);
  for (const on of stars) {
    const s = document.createElement("span");
    s.className = on ? "star on" : "star";
    s.textContent = "★";
    el.appendChild(s);
  }
  return el;
}

// Deterministic mountain silhouette for a map card, from its id + difficulty.
function mountainArt(map = {}) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 120 44");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.classList.add("map-art");
  svg.classList.add(`map-art-d${Math.min(5, Math.max(1, map.difficulty ?? 1))}`);

  let s = 7;
  for (const ch of String(map.id || "peak")) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

  const peaks = 2 + (map.difficulty ?? 1);
  const step = 120 / peaks;
  let d = "M0 44";
  for (let i = 0; i < peaks; i++) {
    const x = step * i;
    const h = 12 + rnd() * 26;
    d += ` L${(x + step * 0.5).toFixed(1)} ${(44 - h).toFixed(1)} L${(x + step).toFixed(1)} ${(44 - h * 0.35).toFixed(1)}`;
  }
  d += " L120 44 Z";

  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", d);
  svg.appendChild(path);

  // A little snow cap line on the tallest peak.
  const cap = document.createElementNS(NS, "path");
  cap.setAttribute("d", "M" + d.split(" L").slice(1, 3).join(" L"));
  cap.classList.add("map-art-cap");
  svg.appendChild(cap);
  return svg;
}

function difficultyPips(difficulty) {
  const el = document.createElement("span");
  el.className = "pips";
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", `Difficulty ${difficulty} of 3`);
  for (let i = 1; i <= 3; i++) {
    const pip = document.createElement("i");
    pip.className = i <= difficulty ? "pip pip-on" : "pip";
    el.appendChild(pip);
  }
  return el;
}

function readBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

// 1 -> 1st, 2 -> 2nd, 3 -> 3rd, 11 -> 11th ...
function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

export class Hud {
  constructor(options = {}) {
    // HUD instruments.
    this.root = $("hud");
    this.speedFill = $("speed-fill");
    this.speedValue = $("stat-speed");
    this.altTape = $("alt-tape");
    this.altWindow = $("alt-window");
    this.altScale = $("alt-scale");
    this.score = $("stat-score");
    this.dist = $("stat-dist");
    this.ringsValue = $("stat-rings");
    this.altValue = $("stat-alt");
    this.combo = $("combo");
    this.recoverEl = $("recover");
    this.comboValue = $("combo-value");
    this.ringFlash = $("ring-flash");
    this.touchActions = $("touch-actions");
    this.finishCue = $("finish-cue");
    this.onboard = $("onboard");
    this.overGradeRow = $("over-grade-row");
    this.ghostGap = $("ghost-gap");
    this.rivalGapEl = $("rival-gap");
    this.pullup = $("pullup");
    this.skimEl = $("skim");
    this.proxEl = $("prox");
    this.proxMultEl = $("prox-mult");
    this.missionList = $("mission-list");
    this.secretCount = $("secret-count");
    this.rankEl = $("style-rank");
    this.rankLetter = $("style-rank-letter");
    this.rankFill = $("style-rank-fill");
    this.charPerk = $("char-perk");
    this.hintEl = $("hint");
    this._hints = new Set();
    this._hintTimer = null;
    this._lineKind = "";
    this._lineUntil = 0;
    this._lastQuip = new Map();

    // Progression instruments.
    this.hudLevel = $("hud-level");
    this.hudXpFill = $("hud-xp-fill");
    this.menuLevelBadge = $("menu-level-badge");
    this.menuXpText = $("menu-xp-text");
    this.menuXpFill = $("menu-xp-fill");
    this.menuStats = $("menu-stats");
    this.overXpMeter = $("over-xp-meter");
    this.overLevelBadge = $("over-level-badge");
    this.overXpText = $("over-xp-text");
    this.overXpFill = $("over-xp-fill");
    this.overLevelUp = $("over-levelup");
    this.overNext = $("over-next");
    this.unlockCelebrate = $("unlock-celebrate");

    // Overlays.
    this.start = $("start");
    this.startBest = $("start-best");
    this.charPicker = $("pick-character");
    this.mapPicker = $("pick-map");
    this.liveryRow = $("livery-row");
    this.charTagline = $("char-tagline");
    this.menuLevel = $("menu-level");
    this.dailyBtn = $("btn-daily");
    this.soundBtn = $("btn-sound");
    this.over = $("over");
    this.overEyebrow = $("over-eyebrow");
    this.overTitle = $("over-title");
    this.overDist = $("over-dist");
    this.overTop = $("over-top");
    this.overRings = $("over-rings");
    this.overScore = $("over-score");
    this.overXp = $("over-xp");
    this.overLevel = $("over-level");
    this.overUnlocks = $("over-unlocks");
    this.overBest = $("over-best");
    this.overHighlights = $("over-highlights");
    this.overGrade = $("over-grade");
    this.overGradeLabel = $("over-grade-label");
    this.overMedal = $("over-medal");
    this.overPersonal = $("over-personal");
    this.shareBtn = $("btn-share");
    this.shareBtn?.setAttribute("aria-live", "polite");
    this.pauseOverlay = $("pause");
    this.quitBtn = $("btn-quit");

    // Optional host callbacks: main.js can pause the loop / leave the run.
    this.onPause = options.onPause ?? null;
    this.onResume = options.onResume ?? null;
    this.onRestart = options.onRestart ?? null;
    this.onQuit = options.onQuit ?? null;

    this.playing = false;
    this.paused = false;
    this.frozen = null; // player.update patch used when no host handles pause
    this.comboCount = 0;
    this.comboAt = 0;
    this.comboExternal = false;
    this.rings = 0;
    this.ringsExternal = false;
    this.shareLine = "";
    this.tapeH = 0;
    this._lastFocus = null;

    // Progression state: the profile is owned by main.js, cached here for UI.
    this.profile = null;
    this.selectedCharacterId = null;
    this.selectedMapId = null;
    this.unlockTimer = 0;

    this.#buildTape();
    this.#bindPause();
    $("btn-onboard-ok")?.addEventListener("click", () => this.hideTutorial());
    this.#bindJoystick();
    this.#bindShare();
    this.#bindPickerKeys(this.charPicker);
    this.#bindPickerKeys(this.mapPicker);
    this.#watchRail(this.charPicker);
    this.#watchRail(this.mapPicker);
    this.#syncSound();
    this.refreshBest();

    addEventListener("resize", () => {
      this.tapeH = this.altWindow?.clientHeight || 0;
    });
  }

  // ------------------------------------------------------------- state

  setPlaying(on) {
    this.playing = !!on;
    this.root?.classList.toggle("hidden", !on);
    if (!on) {
      this.#hidePullup();
      this.#setCombo(0);
      this.ghostGap?.classList.add("hidden");
      this.rivalGapEl?.classList.add("hidden");
      this.finishCue?.classList.add("hidden");
      this.recoverEl?.classList.add("hidden");
      this.touchActions?.classList.add("hidden");
      this.root?.classList.remove("stalling");
      this.hideTutorial();
      if (this.paused) {
        this.paused = false;
        this.#unfreeze();
        this.hidePause();
        this.onResume?.();
      }
    } else {
      this.#setRings(0);
      this.#setCombo(0);
      // Never let a previous run's flash or hint leak into the new one.
      if (this.ringFlash) {
        this.ringFlash.textContent = "";
        this.ringFlash.classList.remove("pop");
      }
      if (this.hintEl) {
        clearTimeout(this._hintTimer);
        this.hintEl.classList.add("hidden");
        this.hintEl.classList.remove("show");
        this.hintEl.textContent = "";
      }
      this.ringsExternal = false;
      this.comboExternal = false;
      this.tapeH = this.altWindow?.clientHeight || 0;
      // Touch action buttons only on touch devices (or after a first touch).
      this.touchActions?.classList.toggle("hidden", !document.body.classList.contains("touch-ui"));
      this.#hideCelebration();
      this.#syncHudLevel();
    }
  }

  showTutorial() {
    this.onboard?.classList.remove("hidden");
    this.onboard?.setAttribute("aria-modal", "true");
    this.touchActions?.classList.add("hidden");
    $("btn-onboard-ok")?.focus({ preventScroll: true });
  }

  isTutorialOpen() {
    return !!this.onboard && !this.onboard.classList.contains("hidden");
  }

  hideTutorial() {
    if (!this.onboard || this.onboard.classList.contains("hidden")) return;
    this.onboard.classList.add("hidden");
    if (this.playing && !this.paused && document.body.classList.contains("touch-ui")) {
      this.touchActions?.classList.remove("hidden");
    }
  }

  showStart(on) {
    this.start?.classList.toggle("hidden", !on);
    if (on) {
      this.#hideCelebration();
      this.refreshBest();
      this.#syncSound();
    }
  }

  // Character / mountain selectors on the start screen.
  renderPickers(payload = {}) {
    const {
      characters = [],
      maps = [],
      selectedCharacter,
      selectedMap,
      onCharacter,
      onMap,
    } = payload;
    if (selectedCharacter) this.selectedCharacterId = selectedCharacter;
    if (selectedMap) this.selectedMapId = selectedMap;
    this.#renderCards(this.charPicker, characters, selectedCharacter, onCharacter, "flyer");
    this.#renderCards(this.mapPicker, maps, selectedMap, onMap, "map");
    this.#renderMissions(payload.missions);
    if (this.secretCount) {
      const sec = payload.secrets;
      this.secretCount.textContent = sec ? `Secrets ${sec.found}/${sec.total}` : "";
    }
    const selected = characters.find((c) => c.id === selectedCharacter);
    this.#renderLiveries(selected, payload.onLivery);
    if (this.charPerk) this.charPerk.textContent = selected?.perk ? `${selected.perk.name} - ${selected.perk.desc}` : "";
  }

  // The selected mountain's three goals, with the ones already earned checked.
  #renderMissions(missions = []) {
    if (!this.missionList) return;
    this.missionList.replaceChildren(
      ...missions.map((m) => {
        const li = document.createElement("li");
        li.className = "mission" + (m.done ? " mission-done" : "");
        const tick = document.createElement("span");
        tick.className = "mission-tick";
        tick.textContent = m.done ? "✓" : "○";
        const text = document.createElement("span");
        text.className = "mission-text";
        text.textContent = m.title;
        const xp = document.createElement("span");
        xp.className = "mission-xp";
        xp.textContent = `+${m.xp} XP`;
        li.append(tick, text, xp);
        return li;
      }),
    );
  }

  // Livery swatches for the selected flyer.
  #renderLiveries(item, onPick) {
    if (!this.liveryRow) return;
    this.liveryRow.textContent = "";
    if (!item?.liveries?.length) return;
    for (const l of item.liveries) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "livery" + (l.selected ? " livery-on" : "") + (l.locked ? " livery-locked" : "");
      b.disabled = !!l.locked;
      b.title = l.locked ? `${l.name} - ${l.unlockHint}` : l.name;
      b.setAttribute("aria-label", b.title);
      b.setAttribute("aria-pressed", l.selected ? "true" : "false");
      b.style.setProperty("--swatch", l.color);
      if (!l.locked) b.addEventListener("click", () => onPick?.(l.id));
      this.liveryRow.appendChild(b);
    }
  }

  setMenuLevel(profile, stars = null) {
    this.profile = profile || null;
    if (!profile) return;
    const prog = xpProgress(profile.xp || 0);
    if (this.menuLevelBadge) this.menuLevelBadge.textContent = `Lv ${prog.level}`;
    if (this.menuXpText) this.menuXpText.textContent = `${fmt(prog.into)} / ${fmt(prog.span)} XP to level ${prog.level + 1}`;
    if (this.menuXpFill) this.menuXpFill.style.width = `${prog.pct.toFixed(1)}%`;
    if (this.menuStats) {
      const runs = profile.runs || 0;
      const rings = profile.rings || 0;
      this.menuStats.textContent =
        `${runs} run${runs === 1 ? "" : "s"} · ${rings} ring${rings === 1 ? "" : "s"} · ${fmt(prog.total)} XP total` +
        (stars != null ? ` · ${stars} ★` : "");
    }
    this.#syncMapBests();
    this.#syncHudLevel();
    this.refreshBest();
  }

  hideOver() {
    this.over?.classList.add("hidden");
    this.#hideCelebration();
  }

  // ------------------------------------------------------------ in-run

  update({ speedKmh = 0, altitude = 0, score = 0, distance = 0, rings, combo, skim, surge = 0, surgeActive = 0, prox = 1, rank = "D", rankPct = 0, ghostGap = null, race = null, finishIn = null, stall = 0, recovering = false } = {}) {
    this.recoverEl?.classList.toggle("hidden", !recovering);
    const speed = Math.max(0, speedKmh);
    if (this.speedValue) this.speedValue.textContent = Math.round(speed);
    if (this.speedFill) this.speedFill.style.width = `${Math.min(100, (speed / SPEED_MAX) * 100).toFixed(1)}%`;
    this.root?.classList.toggle("hot", speed > SPEED_MAX * 0.85);

    const alt = Math.max(0, altitude);
    if (this.altValue) this.altValue.textContent = Math.round(alt);
    if (this.altScale) {
      if (!this.tapeH) this.tapeH = this.altWindow?.clientHeight || 0;
      const a = Math.min(alt, TAPE_MAX);
      // The scale is anchored at the window bottom and ticks sit `m` px above
      // it, so the tick for the current altitude lands on the marker when the
      // whole scale is shifted down by (altitude - half the window).
      this.altScale.style.transform = `translateY(${(a - this.tapeH / 2).toFixed(1)}px)`;
    }
    this.altTape?.classList.toggle("low", alt < 80);

    if (this.score) this.score.textContent = fmt(score);
    if (this.dist) this.dist.textContent = fmt(distance);
    if (rings != null) {
      this.ringsExternal = true;
      this.#setRings(rings);
    }
    if (combo != null) {
      // The host owns combo timing when it passes a value each frame.
      this.comboExternal = true;
      this.#setCombo(combo);
    }
    if (this.skimEl) {
      const active = surgeActive > 0;
      const on = active || skim > 0.05 || surge > 0.02;
      this.skimEl.classList.toggle("hidden", !on);
      if (on) {
        this.skimEl.style.setProperty("--skim", active ? "1" : (skim || 0).toFixed(2));
        this.skimEl.style.setProperty("--surge", active ? (surgeActive / 2.2).toFixed(2) : surge.toFixed(2));
        this.skimEl.classList.toggle("surge", active);
        this.skimEl.textContent = active ? "Surge!" : skim > 0.05 ? "Ground effect" : "Flow";
      }
    }

    if (this.proxEl) {
      const on = prox > 1.08;
      this.proxEl.classList.toggle("hidden", !on);
      if (on) {
        this.proxEl.style.setProperty("--prox", ((prox - 1) / 2).toFixed(2));
        if (this.proxMultEl) this.proxMultEl.textContent = `×${prox.toFixed(1)}`;
      }
    }

    if (this.rankEl) {
      this.rankEl.classList.toggle("hidden", !rank || rank === "D");
      for (const r of ["C", "B", "A", "S"]) this.rankEl.classList.toggle(`rank-${r}`, r === rank);
      if (this.rankLetter) this.rankLetter.textContent = rank;
      if (this.rankFill) this.rankFill.style.width = `${(rankPct * 100).toFixed(0)}%`;
    }

    // Live split against the personal-best ghost: negative = ahead of it.
    if (this.ghostGap) {
      const has = Number.isFinite(ghostGap);
      this.ghostGap.classList.toggle("hidden", !has);
      if (has) {
        const ahead = ghostGap < -0.05;
        const behind = ghostGap > 0.05;
        this.ghostGap.classList.toggle("ahead", ahead);
        this.ghostGap.classList.toggle("behind", behind);
        const sign = ahead ? "−" : "+";
        this.ghostGap.textContent = `BEST ${sign}${Math.abs(ghostGap).toFixed(1)}s`;
      }
    }

    // Race mode: position in the pack and the gap to the racer adjacent on
    // the road - the one ahead while chasing, the closest chaser while leading.
    if (this.rivalGapEl) {
      const has = !!race && Number.isFinite(race.gap);
      this.rivalGapEl.classList.toggle("hidden", !has);
      if (has) {
        const lead = race.kind === "lead";
        this.rivalGapEl.classList.toggle("ahead", lead);
        this.rivalGapEl.classList.toggle("behind", !lead);
        const gap = `${Math.abs(race.gap).toFixed(1)}s`;
        const place = `${ordinal(race.pos).toUpperCase()} OF ${race.total}`;
        this.rivalGapEl.textContent = lead
          ? `${place} · ${gap} LEAD`
          : `${place} · ${gap} TO ${String(race.name || "").toUpperCase()}`;
      }
    }

    // Finish-line cue: distance to the gate appears in the last 600 m.
    if (this.finishCue) {
      const showFinish = Number.isFinite(finishIn) && finishIn > 0 && finishIn <= 600;
      this.finishCue.classList.toggle("hidden", !showFinish);
      if (showFinish) {
        this.finishCue.textContent = `FINISH ${Math.round(finishIn)} m`;
        this.finishCue.classList.toggle("near", finishIn < 160);
      }
    }
    this.root?.classList.toggle("stalling", stall > 0.05);

    this.#checkCombo();
    this.#updatePullup(alt);
  }

  // Shared one-line slot above the joystick: teaching hints and flyer quips.
  #showLine(text, ms, kind = "hint") {
    if (!this.hintEl || !text) return;
    this.hintEl.textContent = text;
    this.hintEl.classList.toggle("quip", kind === "quip");
    this.hintEl.classList.remove("hidden");
    void this.hintEl.offsetWidth;
    this.hintEl.classList.add("show");
    this._lineKind = kind;
    this._lineUntil = performance.now() + ms;
    clearTimeout(this._hintTimer);
    this._hintTimer = setTimeout(() => {
      this.hintEl.classList.remove("show");
      this._hintTimer = setTimeout(() => this.hintEl.classList.add("hidden"), 400);
    }, ms);
  }

  // One-line teaching hints, each shown once per session.
  showHint(id, text, ms = 3800) {
    if (!this.hintEl || this._hints.has(id)) return;
    this._hints.add(id);
    this.#showLine(text, ms, "hint");
  }

  // A selected flyer's one-liner for a moment (launch / ring / boost /
  // nearMiss / crash). Never repeats the previous line for the same moment.
  // Returns false when the flyer has no line or a teaching hint is still up.
  showQuip(kind = "launch", ms = 2600) {
    if (!this.hintEl) return false;
    if (performance.now() < this._lineUntil && this._lineKind === "hint") return false;
    const character = characterById(this.selectedCharacterId || this.profile?.selectedCharacter);
    const pool = character?.quips?.[kind];
    if (!Array.isArray(pool) || !pool.length) return false;
    const key = `${character.id}:${kind}`;
    const last = this._lastQuip.get(key);
    let pick = pool[Math.floor(Math.random() * pool.length)];
    if (pool.length > 1 && pick === last) pick = pool[(pool.indexOf(pick) + 1) % pool.length];
    this._lastQuip.set(key, pick);
    this.#showLine(pick, ms, "quip");
    return true;
  }

  flashRing(text) {
    this.announce(text);
    if (/ring/i.test(text) && !this.ringsExternal) this.#setRings(this.rings + 1);
    this.bumpCombo();
  }

  // Big centre callout without the ring/combo side effects.
  announce(text) {
    if (!this.ringFlash || !text) return;
    this.ringFlash.textContent = text;
    this.ringFlash.classList.remove("pop");
    void this.ringFlash.offsetWidth;
    this.ringFlash.classList.add("pop");
  }

  #setRings(n) {
    this.rings = Math.max(0, n | 0);
    if (this.ringsValue) this.ringsValue.textContent = this.rings;
  }

  #updatePullup(alt) {
    if (!this.pullup) return;
    const on = this.playing && alt < 80;
    this.pullup.classList.toggle("hidden", !on);
    this.pullup.classList.toggle("urgent", alt < 35);
    this.root?.classList.toggle("danger", this.playing && alt < 40);
  }

  #hidePullup() {
    this.pullup?.classList.add("hidden");
    this.root?.classList.remove("danger");
  }

  // ------------------------------------------------------------ combo

  get comboMultiplier() {
    return this.comboCount >= 2 ? Math.min(this.comboCount, COMBO_MAX) : 1;
  }

  // Chain another ring (or near miss) into the combo. Also the hook main.js
  // can call on a near miss.
  bumpCombo(n = 1) {
    const now = performance.now();
    this.comboCount = now - this.comboAt < COMBO_WINDOW ? this.comboCount + n : n;
    this.comboAt = now;
    this.#renderCombo(true);
  }

  #setCombo(n) {
    this.comboCount = Math.max(0, n | 0);
    this.comboAt = performance.now();
    this.#renderCombo(false);
  }

  #checkCombo() {
    if (this.comboExternal) return;
    if (this.comboCount > 0 && performance.now() - this.comboAt > COMBO_WINDOW) this.#setCombo(0);
  }

  #renderCombo(bump) {
    if (!this.combo) return;
    const on = this.comboCount >= 2;
    this.combo.classList.toggle("hidden", !on);
    if (this.comboValue) this.comboValue.textContent = `×${this.comboMultiplier}`;
    if (on && bump) {
      this.combo.classList.remove("bump");
      void this.combo.offsetWidth;
      this.combo.classList.add("bump");
    }
  }

  // ------------------------------------------------------------- tape

  #buildTape() {
    if (!this.altScale) return;
    const frag = document.createDocumentFragment();
    for (let m = 0; m <= TAPE_MAX; m += TAPE_STEP) {
      const tick = document.createElement("span");
      const major = m % 50 === 0;
      tick.className = major ? "tick major" : "tick";
      tick.style.bottom = `${m}px`;
      if (major) tick.dataset.label = m;
      frag.appendChild(tick);
    }
    this.altScale.appendChild(frag);
  }

  // ------------------------------------------------------------ pause

  #bindPause() {
    $("btn-pause")?.addEventListener("click", () => this.requestPause());
    $("btn-resume")?.addEventListener("click", () => this.resume());
    $("btn-pause-restart")?.addEventListener("click", () => {
      this.#leavePause();
      this.onResume?.();
      if (this.onRestart) this.onRestart();
      else window.__summitRush?.startRun?.();
    });
    this.quitBtn?.addEventListener("click", () => {
      this.#leavePause();
      if (this.onQuit) this.onQuit();
      // No host callback (main.js owns the menu state): a reload is the
      // closest equivalent to quitting back to the start screen.
      else location.reload();
    });

    addEventListener("keydown", (e) => {
      if ((e.code !== "Escape" && e.code !== "KeyP") || !this.playing) return;
      // The settings sheet owns Escape while it is open.
      if (!$("settings")?.classList.contains("hidden")) return;
      // The first-run card is a modal too: Escape dismisses it instead of
      // opening the pause overlay behind it.
      if (this.isTutorialOpen()) {
        if (e.code === "Escape") { e.preventDefault(); this.hideTutorial(); }
        return;
      }
      if (this.paused) this.resume();
      else this.requestPause();
    });

    // Keep keyboard focus inside the open modal so Tab never wanders onto
    // HUD elements underneath the overlay.
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const settingsOverlay = $("settings");
      const container = !settingsOverlay?.classList.contains("hidden")
        ? settingsOverlay.querySelector(".panel")
        : this.isTutorialOpen()
          ? this.onboard
          : this.paused
            ? this.pauseOverlay
            : (!this.over?.classList.contains("hidden") ? this.over : null);
      if (container) this.#trapTab(e, container);
    });

    // Coming back from another app or a locked phone should not cost a run.
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.playing && !this.paused) this.requestPause();
    });
  }

  #trapTab(e, container) {
    const focusables = [...container.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (!container.contains(active)) {
      e.preventDefault();
      first.focus({ preventScroll: true });
    } else if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus({ preventScroll: true });
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus({ preventScroll: true });
    }
  }

  requestPause() {
    if (this.paused || !this.playing) return;
    this.paused = true;
    // With no host callback, freeze the flight model so the run really pauses.
    if (!this.onPause) this.#freeze();
    this.onPause?.();
    this.showPause();
  }

  resume() {
    if (!this.paused) return;
    this.#leavePause();
    this.onResume?.();
  }

  #leavePause() {
    this.paused = false;
    this.#unfreeze();
    this.hidePause();
  }

  showPause() {
    $("joystick")?.classList.add("hidden");
    this.touchActions?.classList.add("hidden");
    this.pauseOverlay?.classList.remove("hidden");
    // Move keyboard focus into the dialog so Tab cannot wander into the HUD
    // underneath it.
    this._lastFocus = document.activeElement;
    $("btn-resume")?.focus({ preventScroll: true });
  }

  hidePause() {
    this.pauseOverlay?.classList.add("hidden");
    if (this.playing && document.body.classList.contains("touch-ui")) {
      this.touchActions?.classList.remove("hidden");
    }
    if (this._lastFocus?.isConnected) this._lastFocus.focus({ preventScroll: true });
    this._lastFocus = null;
  }

  #freeze() {
    const player = window.__summitRush?.player;
    if (!player || this.frozen) return;
    this.frozen = { player, update: player.update };
    player.update = () => {};
  }

  #unfreeze() {
    if (!this.frozen) return;
    this.frozen.player.update = this.frozen.update;
    this.frozen = null;
  }

  // ------------------------------------------------------------- touch

  // Mirrors the drag that player.js already reads, as a visual stick.
  #bindJoystick() {
    const canvas = $("game");
    const base = $("joystick");
    const knob = $("joystick-knob");
    if (!canvas || !base || !knob) return;
    const R = 44;
    let id = null;
    let ox = 0;
    let oy = 0;

    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" || id !== null) return;
      id = e.pointerId;
      ox = e.clientX;
      oy = e.clientY;
      base.style.left = `${ox}px`;
      base.style.top = `${oy}px`;
      base.classList.remove("hidden");
      knob.style.transform = "translate(-50%, -50%)";
    });
    canvas.addEventListener("pointermove", (e) => {
      if (e.pointerId !== id) return;
      const dx = Math.max(-R, Math.min(R, e.clientX - ox));
      const dy = Math.max(-R, Math.min(R, e.clientY - oy));
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      base.classList.add("hidden");
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
  }

  // ------------------------------------------------------------ selectors

  #renderCards(container, items, selectedId, onPick, kind) {
    if (!container) return;
    const focusedId = container.contains(document.activeElement)
      ? document.activeElement?.dataset?.id
      : null;
    container.textContent = "";
    const catalog = kind === "flyer" ? CHARACTERS : MAPS;

    for (const it of items) {
      const entry = catalog.find((c) => c.id === it.id) || {};
      const locked = !!it.locked;
      const selected = it.id === selectedId;
      const card = document.createElement("button");
      card.type = "button";
      card.dataset.id = it.id;
      card.className =
        "card " +
        (kind === "flyer" ? "card-flyer " : "card-map ") +
        (selected ? "card-on " : "") +
        (locked ? "card-locked" : "");
      card.setAttribute("aria-pressed", String(selected));
      if (locked) card.setAttribute("aria-disabled", "true");

      const top = document.createElement("span");
      top.className = "card-top";

      if (kind === "flyer") {
        const avatar = document.createElement("span");
        avatar.className = "card-avatar";
        avatar.setAttribute("aria-hidden", "true");
        if (it.portrait) {
          const img = document.createElement("img");
          img.src = it.portrait;
          img.alt = "";
          img.decoding = "async";
          avatar.appendChild(img);
        } else {
          avatar.textContent = (it.name || "?").slice(0, 1).toUpperCase();
        }
        const colors = entry.colors || {};
        if (colors.suit != null) avatar.style.setProperty("--suit", hex(colors.suit));
        if (colors.accent != null) avatar.style.setProperty("--accent", hex(colors.accent));
        top.appendChild(avatar);
      }

      if (kind === "map") {
        const art = document.createElement("span");
        art.className = "card-art";
        art.setAttribute("aria-hidden", "true");
        art.appendChild(mountainArt(entry));
        card.appendChild(art);
      }

      const heading = document.createElement("span");
      heading.className = "card-heading";
      const name = document.createElement("span");
      name.className = "card-name";
      name.textContent = it.name;
      const sub = document.createElement("span");
      sub.className = "card-sub";
      // main.js packs "best N" into the subtitle for maps; the meta row owns it.
      const subText = kind === "map" && /^best\s/i.test(it.sub || "") ? "" : it.sub;
      sub.textContent = subText || entry.tagline || "";
      heading.append(name, sub);
      top.appendChild(heading);
      card.appendChild(top);

      if (kind === "flyer" && entry.stats) {
        const stats = document.createElement("span");
        stats.className = "stats";
        for (const [key, label] of STAT_KEYS) {
          const value = entry.stats[key] ?? 1;
          const row = document.createElement("span");
          row.className = "stat-row";
          row.title = `${label} ×${value.toFixed(2)}`;
          const statName = document.createElement("span");
          statName.className = "stat-name";
          statName.textContent = label;
          const track = document.createElement("span");
          track.className = "stat-track";
          const fill = document.createElement("span");
          fill.className = "stat-fill";
          fill.style.width = `${statPct(value).toFixed(0)}%`;
          track.appendChild(fill);
          row.append(statName, track);
          stats.appendChild(row);
        }
        card.appendChild(stats);
      }

      if (kind === "map") {
        const meta = document.createElement("span");
        meta.className = "map-meta";
        meta.appendChild(difficultyPips(entry.difficulty ?? 1));
        const best = document.createElement("span");
        best.className = "map-best";
        best.textContent = this.#mapBestLabel(it);
        meta.appendChild(best);
        if (Array.isArray(it.stars)) meta.appendChild(starRow(it.stars));
        card.appendChild(meta);
        if (it.completion) {
          const comp = document.createElement("span");
          comp.className = "map-completion";
          comp.textContent = it.completion;
          card.appendChild(comp);
        }
      }

      if (locked) {
        const lock = document.createElement("span");
        lock.className = "card-lock";
        lock.textContent = `Locked · ${titleCase(it.unlockHint || "keep flying to unlock")}`;
        card.appendChild(lock);
      } else {
        card.addEventListener("click", () => onPick?.(it.id));
      }

      container.appendChild(card);
    }

    if (focusedId) container.querySelector(`[data-id="${focusedId}"]`)?.focus();
    container._updateRail?.();
    if (kind === "flyer" && this.charTagline) {
      const sel = items.find((i) => i.id === selectedId);
      this.charTagline.textContent = sel?.sub || "";
    }
  }

  // Arrow keys move between cards; Enter/Space are the native button press.
  #bindPickerKeys(container) {
    if (!container) return;
    container.addEventListener("keydown", (e) => {
      const cards = [...container.querySelectorAll(".card")];
      if (!cards.length) return;
      const i = cards.indexOf(document.activeElement);
      if (i < 0) return;
      let next = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = cards[(i + 1) % cards.length];
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = cards[(i - 1 + cards.length) % cards.length];
      else if (e.key === "Home") next = cards[0];
      else if (e.key === "End") next = cards[cards.length - 1];
      if (!next) return;
      e.preventDefault();
      next.focus();
    });
  }

  // Keep the rail's edge fades in sync with what is actually scrollable.
  #watchRail(container) {
    if (!container) return;
    const update = () => {
      const max = container.scrollWidth - container.clientWidth;
      container.classList.toggle("can-left", container.scrollLeft > 2);
      container.classList.toggle("can-right", container.scrollLeft < max - 2);
    };
    container.addEventListener("scroll", update, { passive: true });
    // Let a vertical mouse wheel scroll the rail sideways.
    container.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const max = container.scrollWidth - container.clientWidth;
      if (max <= 0) return;
      container.scrollLeft = Math.max(0, Math.min(max, container.scrollLeft + e.deltaY));
      e.preventDefault();
    }, { passive: false });
    addEventListener("resize", update);
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(update).observe(container);
    container._updateRail = update;
    update();
  }

  #mapBestLabel(it) {
    const map = MAPS.find((m) => m.id === it.id);
    if (map && this.profile) {
      const best = mapProgressSummary(map, this.profile).bestScore;
      return best > 0 ? `Best ${fmt(best)}` : "Not flown";
    }
    // Before the profile is cached, main.js puts "best N" in the subtitle.
    if (it.sub && /^best\s/i.test(it.sub)) return it.sub.replace(/^best/i, "Best");
    return "Not flown";
  }

  #syncMapBests() {
    if (!this.profile || !this.mapPicker) return;
    for (const card of this.mapPicker.querySelectorAll(".card-map")) {
      const map = MAPS.find((m) => m.id === card.dataset.id);
      const el = card.querySelector(".map-best");
      if (!map || !el) continue;
      const best = mapProgressSummary(map, this.profile).bestScore;
      el.textContent = best > 0 ? `Best ${fmt(best)}` : "Not flown";
    }
  }

  // ------------------------------------------------------------ extras

  #syncSound() {
    if (!this.soundBtn) return;
    const muted = storedMute();
    if (muted === null) return;
    this.setSoundState(!muted);
  }

  // Today's daily-challenge label under the mountain rail.
  setDaily(text) {
    if (!this.dailyBtn) return;
    this.dailyBtn.textContent = text || "";
    this.dailyBtn.classList.toggle("hidden", !text);
  }

  // Accessibility: reduced camera shake.
  setMotionState(reduced) {
    const btn = $("btn-motion");
    if (!btn) return;
    btn.textContent = reduced ? "Reduce motion: on" : "Reduce motion: off";
    btn.setAttribute("aria-pressed", String(!!reduced));
  }

  setSoundState(on) {
    if (!this.soundBtn) return;
    this.soundBtn.classList.toggle("off", !on);
    this.soundBtn.setAttribute("aria-pressed", String(on));
    this.soundBtn.setAttribute("aria-label", on ? "Mute sound" : "Turn sound on");
  }

  refreshBest() {
    if (!this.startBest) return;
    const profileBest = this.profile
      ? Math.max(0, ...Object.values(this.profile.bestByMap || {}).map((b) => b?.score || 0))
      : 0;
    const best = profileBest || readBest();
    this.startBest.textContent = best > 0 ? `Personal best: ${fmt(best)}` : "";
  }

  #bindShare() {
    this.shareBtn?.addEventListener("click", async () => {
      if (!this.shareLine || this._sharing) return;
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        try {
          await navigator.share({ title: "Summit Rush", text: this.shareLine });
          return;
        } catch {}
      }
      this._sharing = true;
      const wasFocused = document.activeElement === this.shareBtn;
      const old = this._shareOld || this.shareBtn.textContent;
      this._shareOld = old;
      const ok = await copyText(this.shareLine);
      this.shareBtn.textContent = ok ? "Copied!" : "Copy failed";
      if (wasFocused || document.activeElement === document.body) this.shareBtn.focus({ preventScroll: true });
      clearTimeout(this._shareTimer);
      this._shareTimer = setTimeout(() => {
        this.shareBtn.textContent = old;
        this._shareOld = null;
        this._sharing = false;
      }, 1600);
    });
  }

  // ----------------------------------------------------------- summary

  showOver({
    title,
    eyebrow,
    distance = 0,
    topSpeed = 0,
    rings = 0,
    score = 0,
    best = 0,
    grade,
    xp = 0,
    level = 1,
    levelUp = false,
    unlocks = [],
    mapId,
    medal = null,
    medalNext = 0,
    medalNextLabel = "Bronze",
    highlights = [],
    finished = true,
    casual = false,
    recorded = true,
    modeLabel = "",
    dailyDate = null,
    dailyBest = 0,
    challengeLabel = "Daily",
    personal = null,
  } = {}) {
    if (this.overEyebrow) this.overEyebrow.textContent = eyebrow;
    if (this.overTitle) this.overTitle.textContent = title;
    if (this.overDist) this.overDist.textContent = `${fmt(distance)} m`;
    if (this.overTop) this.overTop.textContent = `${Math.round(topSpeed)} km/h`;
    if (this.overRings) this.overRings.textContent = rings;
    if (this.overScore) this.overScore.textContent = fmt(score);
    if (this.overXp) this.overXp.textContent = `+${fmt(xp)}`;

    // The profile cached from setMenuLevel is the pre-run state, so the meter
    // animates from where the player was to where this run took them.
    const gained = Math.max(0, Math.round(Number(xp) || 0));
    const before = this.profile ? this.profile.xp || 0 : Math.max(0, xpForLevel(level) - gained);
    const after = before + gained;
    const prog = xpProgress(after);
    const leveled = this.profile ? prog.level > xpProgress(before).level : !!levelUp;

    if (this.overLevel) this.overLevel.textContent = leveled ? `${prog.level} ↑` : String(prog.level);

    const g = grade ?? gradeFor({ distance, rings, topSpeed });
    // Landing grade only belongs to a finish; crashes are DNF, not a grade.
    this.overGradeRow?.classList.toggle("hidden", !finished);
    if (this.overGrade) {
      this.overGrade.textContent = g;
      this.overGrade.className = `grade grade-${g.toLowerCase()}`;
    }
    if (this.overGradeLabel) this.overGradeLabel.textContent = GRADE_COPY[g] ?? "";

    if (this.overMedal) {
      if (casual) {
        this.overMedal.textContent = "Practice mode · no medal";
        this.overMedal.className = "over-medal";
      } else if (medal) {
        this.overMedal.textContent = `${medal} medal`;
        this.overMedal.className = `over-medal medal-${medal}`;
      } else if (medalNext) {
        this.overMedal.textContent = `Next medal: ${medalNextLabel} at ${fmt(medalNext)}`;
        this.overMedal.className = "over-medal";
      } else {
        this.overMedal.textContent = "";
        this.overMedal.className = "over-medal hidden";
      }
    }

    const map = mapById(mapId || this.selectedMapId || this.profile?.selectedMap);
    const isPersonal = casual ? false : (personal != null ? personal : (finished && recorded && score > 0 && score >= best));
    if (this.overPersonal) {
      if (casual) {
        this.overPersonal.textContent = "Practice run — not recorded";
        this.overPersonal.classList.remove("hidden");
      } else if (dailyDate) {
        this.overPersonal.textContent = `${challengeLabel} run · best ${fmt(Math.max(dailyBest, score))}`;
        this.overPersonal.classList.remove("hidden");
      } else if (isPersonal) {
        this.overPersonal.textContent = "New personal best!";
        this.overPersonal.classList.remove("hidden");
      } else {
        this.overPersonal.classList.add("hidden");
      }
    }
    if (this.overBest) {
      if (casual) this.overBest.textContent = "Not saved to records";
      else if (dailyDate) this.overBest.textContent = `${map.name} ${challengeLabel.toLowerCase()} best: ${fmt(Math.max(dailyBest, score))}`;
      else this.overBest.textContent = isPersonal ? `${map.name} best: ${fmt(score)}` : `${map.name} best: ${fmt(best)}`;
    }

    if (this.overHighlights) {
      const items = highlights.filter(Boolean);
      this.overHighlights.classList.toggle("hidden", !items.length);
      this.overHighlights.replaceChildren(
        ...items.map((text) => {
          const span = document.createElement("span");
          span.textContent = text;
          return span;
        }),
      );
    }

    const context = [map?.name, casual ? "Zen" : modeLabel, dailyDate ? `${challengeLabel} ${dailyDate}` : null].filter(Boolean).join(" · ");
    const result = casual ? "practice run" : finished ? `grade ${g}` : "crashed";
    this.shareLine =
      `Summit Rush${context ? ` · ${context}` : ""} - ${result}: ${fmt(distance)} m, ${rings} ring${rings === 1 ? "" : "s"}, ` +
      `top ${Math.round(topSpeed)} km/h, ${fmt(score)} pts. Beat it: apps.ruivo.dev/summit-rush/`;

    // Show the panel first so the XP bar has a visible start to animate from.
    this.over?.classList.remove("hidden");
    $("btn-again")?.focus({ preventScroll: true });

    this.#animateXp(before, prog, leveled);
    this.#renderNextUnlock(prog);
    this.#renderUnlocks(unlocks);
    this.#showUnlockCelebration(unlocks);
    this.refreshBest();
  }

  #animateXp(before, prog, leveled) {
    if (this.overLevelBadge) this.overLevelBadge.textContent = `Lv ${prog.level}`;
    if (this.overXpText) this.overXpText.textContent = `${fmt(prog.into)} / ${fmt(prog.span)} XP`;

    if (this.overXpFill) {
      const base = xpForLevel(prog.level);
      const span = Math.max(1, xpForLevel(prog.level + 1) - base);
      const from = Math.max(0, Math.min(100, ((before - base) / span) * 100));
      this.overXpFill.classList.add("no-anim");
      this.overXpFill.style.width = `${from.toFixed(1)}%`;
      void this.overXpFill.offsetWidth;
      this.overXpFill.classList.remove("no-anim");
      this.overXpFill.style.width = `${prog.pct.toFixed(1)}%`;
    }

    this.overXpMeter?.classList.toggle("leveled", leveled);

    if (!this.overLevelUp) return;
    this.overLevelUp.classList.toggle("hidden", !leveled);
    if (!leveled) return;
    this.overLevelUp.textContent = `Level ${prog.level} reached`;
    this.overLevelUp.classList.remove("pulse");
    void this.overLevelUp.offsetWidth;
    this.overLevelUp.classList.add("pulse");
    // audio.js listens for this so the chime plays without touching main.js.
    window.dispatchEvent(new CustomEvent(LEVEL_UP_EVENT, { detail: { level: prog.level } }));
  }

  #renderNextUnlock(prog) {
    if (!this.overNext) return;
    const upcoming = [
      ...CHARACTERS.map((c) => ({ type: "flyer", name: c.name, at: c.unlockLevel || 0 })),
      ...MAPS.map((m) => ({ type: "mountain", name: m.name, at: m.unlockLevel || 0 })),
    ].filter((i) => i.at > prog.level);
    if (!upcoming.length) {
      this.overNext.textContent = "Every flyer and mountain unlocked. The massif is yours.";
      return;
    }
    upcoming.sort((a, b) => a.at - b.at);
    const at = upcoming[0].at;
    const names = upcoming.filter((i) => i.at === at).map((i) => i.name).join(" & ");
    const need = Math.max(0, xpForLevel(at) - prog.total);
    this.overNext.textContent = `Next unlock: ${names} at level ${at} · ${fmt(need)} XP to go`;
  }

  #unlockEntries(unlocks = []) {
    return (unlocks || [])
      .map((u) => {
        if (u && typeof u === "object") return { type: u.type || "unlock", name: u.name || "" };
        const name = String(u);
        if (CHARACTERS.some((c) => c.name === name)) return { type: "character", name };
        if (MAPS.some((m) => m.name === name)) return { type: "map", name };
        return { type: "unlock", name };
      })
      .filter((u) => u.name);
  }

  #renderUnlocks(unlocks) {
    if (!this.overUnlocks) return;
    const entries = this.#unlockEntries(unlocks);
    this.overUnlocks.textContent = "";
    this.overUnlocks.classList.toggle("hidden", !entries.length);
    for (const u of entries) {
      const chip = document.createElement("span");
      chip.className = "unlock-chip";
      const kind = u.type === "character" ? "Flyer" : u.type === "map" ? "Mountain" : "Unlock";
      chip.textContent = `${kind} · ${u.name}`;
      this.overUnlocks.appendChild(chip);
    }
  }

  #showUnlockCelebration(unlocks) {
    const el = this.unlockCelebrate;
    if (!el) return;
    clearTimeout(this.unlockTimer);
    el.textContent = "";
    const entries = this.#unlockEntries(unlocks);
    if (!entries.length) {
      el.classList.add("hidden");
      return;
    }
    entries.forEach((u, i) => {
      const row = document.createElement("div");
      row.className = "unlock-row";
      row.style.animationDelay = `${i * 140}ms`;
      const eyebrow = document.createElement("span");
      eyebrow.className = "unlock-eyebrow";
      eyebrow.textContent =
        u.type === "character" ? "New flyer unlocked" : u.type === "map" ? "New mountain unlocked" : "New unlock";
      const name = document.createElement("span");
      name.className = "unlock-name";
      name.textContent = u.name;
      row.append(eyebrow, name);
      el.appendChild(row);
    });
    el.classList.remove("hidden");
    this.unlockTimer = setTimeout(() => el.classList.add("hidden"), 4600);
  }

  #hideCelebration() {
    clearTimeout(this.unlockTimer);
    this.unlockCelebrate?.classList.add("hidden");
  }

  // ------------------------------------------------------------ level

  #syncHudLevel() {
    if (!this.profile) return;
    const prog = xpProgress(this.profile.xp || 0);
    if (this.hudLevel) this.hudLevel.textContent = `Lv ${prog.level}`;
    if (this.hudXpFill) this.hudXpFill.style.width = `${prog.pct.toFixed(1)}%`;
  }
}
