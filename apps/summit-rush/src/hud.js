// DOM HUD, overlays, combo meter and touch affordances.

import { storedMute } from "./audio.js";

const $ = (id) => document.getElementById(id);

const SPEED_MAX = 420; // km/h at which the gauge is full
const TAPE_MAX = 600; // metres covered by the altitude tape
const TAPE_STEP = 10; // metres between tape ticks
const COMBO_WINDOW = 8000; // ms to chain the next ring into the combo
const COMBO_MAX = 5;
const BEST_KEY = "summit-rush-best";
const COURSE_LENGTH = 8660; // metres, used for grading
const RING_TOTAL = 25; // rings in a clean course, used for grading

const GRADE_COPY = {
  S: "Summit legend",
  A: "Clean descent",
  B: "Solid line",
  C: "Rough landing",
};

const fmt = (n) => Math.round(n).toLocaleString("en-US");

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
    this.comboValue = $("combo-value");
    this.ringFlash = $("ring-flash");
    this.pullup = $("pullup");

    // Overlays.
    this.start = $("start");
    this.startBest = $("start-best");
    this.charPicker = $("pick-character");
    this.mapPicker = $("pick-map");
    this.menuLevel = $("menu-level");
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
    this.overGrade = $("over-grade");
    this.overGradeLabel = $("over-grade-label");
    this.overPersonal = $("over-personal");
    this.shareBtn = $("btn-share");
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

    this.#buildTape();
    this.#bindPause();
    this.#bindJoystick();
    this.#bindShare();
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
      if (this.paused) {
        this.paused = false;
        this.#unfreeze();
        this.hidePause();
        this.onResume?.();
      }
    } else {
      this.#setRings(0);
      this.#setCombo(0);
      this.ringsExternal = false;
      this.comboExternal = false;
      this.tapeH = this.altWindow?.clientHeight || 0;
    }
  }

  showStart(on) {
    this.start?.classList.toggle("hidden", !on);
    if (on) {
      this.refreshBest();
      this.#syncSound();
    }
  }

  // Character / mountain chips on the start screen.
  renderPickers({ characters = [], maps = [], selectedCharacter, selectedMap, onCharacter, onMap } = {}) {
    this.#renderChips(this.charPicker, characters, selectedCharacter, onCharacter);
    this.#renderChips(this.mapPicker, maps, selectedMap, onMap);
  }

  #renderChips(container, items, selectedId, onPick) {
    if (!container) return;
    container.textContent = "";
    for (const it of items) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip" + (it.id === selectedId ? " chip-on" : "") + (it.locked ? " chip-locked" : "");
      b.disabled = !!it.locked;
      const name = document.createElement("span");
      name.className = "chip-name";
      name.textContent = it.name;
      b.appendChild(name);
      const sub = document.createElement("span");
      sub.className = "chip-sub";
      sub.textContent = it.locked ? `Locked - ${it.unlockHint || "keep flying"}` : it.sub || "";
      b.appendChild(sub);
      if (!it.locked) b.addEventListener("click", () => onPick?.(it.id));
      container.appendChild(b);
    }
  }

  setMenuLevel(profile) {
    if (!this.menuLevel || !profile) return;
    this.menuLevel.textContent = `Level ${profile.level} · ${fmt(profile.xp)} XP · ${profile.runs} run${profile.runs === 1 ? "" : "s"}`;
  }

  hideOver() {
    this.over?.classList.add("hidden");
  }

  // ------------------------------------------------------------ in-run

  update({ speedKmh = 0, altitude = 0, score = 0, distance = 0, rings, combo } = {}) {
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

    this.#checkCombo();
    this.#updatePullup(alt);
  }

  flashRing(text) {
    if (this.ringFlash) {
      this.ringFlash.textContent = text;
      this.ringFlash.classList.remove("pop");
      void this.ringFlash.offsetWidth;
      this.ringFlash.classList.add("pop");
    }
    if (/ring/i.test(text) && !this.ringsExternal) this.#setRings(this.rings + 1);
    this.bumpCombo();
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
      if (this.paused) this.resume();
      else this.requestPause();
    });

    // Coming back from another app or a locked phone should not cost a run.
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.playing && !this.paused) this.requestPause();
    });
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
    this.pauseOverlay?.classList.remove("hidden");
  }

  hidePause() {
    this.pauseOverlay?.classList.add("hidden");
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

  // ------------------------------------------------------------ extras

  #syncSound() {
    if (!this.soundBtn) return;
    const muted = storedMute();
    if (muted === null) return;
    this.soundBtn.textContent = muted ? "Sound: off" : "Sound: on";
    this.soundBtn.setAttribute("aria-pressed", String(!muted));
  }

  refreshBest() {
    const best = readBest();
    if (this.startBest) {
      this.startBest.textContent = best > 0 ? `Personal best: ${fmt(best)}` : "No runs yet - set the first mark.";
    }
  }

  #bindShare() {
    this.shareBtn?.addEventListener("click", async () => {
      if (!this.shareLine) return;
      const ok = await copyText(this.shareLine);
      const old = this.shareBtn.textContent;
      this.shareBtn.textContent = ok ? "Copied!" : "Copy failed";
      setTimeout(() => {
        this.shareBtn.textContent = old;
      }, 1600);
    });
  }

  // ----------------------------------------------------------- summary

  showOver({ title, eyebrow, distance = 0, topSpeed = 0, rings = 0, score = 0, best = 0, grade, xp = 0, level = 1, levelUp = false, unlocks = [] } = {}) {
    if (this.overEyebrow) this.overEyebrow.textContent = eyebrow;
    if (this.overTitle) this.overTitle.textContent = title;
    if (this.overDist) this.overDist.textContent = `${fmt(distance)} m`;
    if (this.overTop) this.overTop.textContent = `${Math.round(topSpeed)} km/h`;
    if (this.overRings) this.overRings.textContent = rings;
    if (this.overScore) this.overScore.textContent = fmt(score);
    if (this.overXp) this.overXp.textContent = `+${fmt(xp)}`;
    if (this.overLevel) this.overLevel.textContent = levelUp ? `${level} ↑` : String(level);
    if (this.overUnlocks) {
      this.overUnlocks.textContent = unlocks.length ? `Unlocked: ${unlocks.join(", ")}` : "";
      this.overUnlocks.classList.toggle("hidden", !unlocks.length);
    }

    const g = grade ?? gradeFor({ distance, rings, topSpeed });
    if (this.overGrade) {
      this.overGrade.textContent = g;
      this.overGrade.className = `grade grade-${g.toLowerCase()}`;
    }
    if (this.overGradeLabel) this.overGradeLabel.textContent = GRADE_COPY[g] ?? "";

    const personal = score > 0 && score >= best;
    this.overPersonal?.classList.toggle("hidden", !personal);
    if (this.overBest) this.overBest.textContent = personal ? `Personal best: ${fmt(score)}` : `Best: ${fmt(best)}`;

    this.shareLine =
      `Summit Rush - grade ${g}: ${fmt(distance)} m, ${rings} ring${rings === 1 ? "" : "s"}, ` +
      `top ${Math.round(topSpeed)} km/h, ${fmt(score)} pts. Beat it: apps.ruivo.dev/summit-rush/`;

    this.over?.classList.remove("hidden");
    this.refreshBest();
  }
}
