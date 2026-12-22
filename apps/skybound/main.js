// SKYBOUND 2.0 — STREET BRAWLER · main.js (SB-061 integration)
// Side-scrolling comic-ink beat-'em-up. Locked side-on 2.5D lane.
// Spec: docs/skybound-brawler.md. Owns the loop, input, camera, render
// order, HUD/overlays, settings, audio mapping and the daily leaderboard.
import {
  createGame, ARENAS, WORLD_W,
} from "./game.js";
import { drawFighter } from "./art.js";
import { Street } from "./street.js";
import { FX } from "./fx.js";
import { Sound } from "./audio.js";
import {
  loadMeta, saveMeta, dailySeed, SETTINGS, SETTING_KEYS, defaultMeta,
} from "./meta.js";
import { SKYBOUND_VERSION, SKYBOUND_CHANGELOG } from "./version.js";
import { createSkyboundOnline } from "./net.js";

const VIEW_W = 1280, VIEW_H = 720;
const GROUND_BASE = 474, GROUND_ZSCALE = 1.5;
const SCALE_BASE = 0.9, SCALE_Z = 0.0016;
const STEP = 1 / 60;

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const canvas = $("game");
const ctx = canvas.getContext("2d", { alpha: false });

/* ---------------- meta / settings ---------------- */
let meta = loadMeta();
const opts = () => ({
  reducedMotion: !!meta.settings.reducedMotion,
  highContrast: !!meta.settings.highContrast,
});
function applySettings() {
  const o = opts();
  document.body.classList.toggle("high-contrast", o.highContrast);
  document.body.classList.toggle("reduced-motion", o.reducedMotion);
  document.body.dataset.motion = o.reducedMotion ? "reduced" : "";
  document.body.dataset.contrast = o.highContrast ? "high" : "";
  sound.setMuted(!!meta.settings.mute);
}
function buildSettingsUI() {
  const box = $("settings-fields");
  if (!box) return;
  box.innerHTML = "";
  for (const key of SETTING_KEYS) {
    const spec = SETTINGS[key];
    const row = document.createElement("label");
    row.className = "setting-row";
    const span = document.createElement("span");
    span.textContent = spec.label || key;
    const input = document.createElement("input");
    if (spec.type === "boolean") {
      input.type = "checkbox";
      input.checked = !!meta.settings[key];
      input.addEventListener("change", () => {
        meta.settings[key] = input.checked;
        saveMeta(meta);
        applySettings();
        sound.play("ui");
      });
    }
    row.append(span, input);
    box.append(row);
  }
}

/* ---------------- audio / fx / street ---------------- */
const sound = new Sound();
const fx = new FX();
const street = new Street(1);

/* ---------------- game state ---------------- */
/** @type {"menu"|"playing"|"paused"|"settings"|"results"} */
let view = "menu";
let game = null;
let seed = dailySeed();
let prevView = "menu";
let startedAt = 0;
let elapsed = 0;
let ended = false;
let shakeX = 0, shakeY = 0;
let goPulse = 0;
let bannerTimer = 0;

/* Attract scene (menu backdrop) */
const attract = {
  x: 520, cam: 0, t: 0,
  hero: { x: 520, z: 62, facing: 1, action: "idle", actionT: 0, alt: 0, runPhase: 0, invuln: 0, flash: 0, hp: 100, maxHp: 100 },
  foes: [
    { kind: "grunt", x: 760, z: 50, facing: -1, state: "chase", stateT: 1, alt: 0, hp: 100, maxHp: 100, flash: 0, phase: 1 },
    { kind: "bruiser", x: 900, z: 78, facing: -1, state: "chase", stateT: 2, alt: 0, hp: 160, maxHp: 160, flash: 0, phase: 1 },
    { kind: "thrower", x: 1010, z: 34, facing: -1, state: "chase", stateT: 3, alt: 0, hp: 70, maxHp: 70, flash: 0, phase: 1 },
  ],
  fx: new FX(),
};

/* ---------------- online (daily leaderboard) ---------------- */
let online = null;
try {
  online = createSkyboundOnline({ storage: globalThis.localStorage, seed });
} catch {
  online = null;
}

/* ---------------- input ---------------- */
const input = { mx: 0, mz: 0, strike: false, dash: false };
const keys = new Set();
let touchStrike = false, touchDash = false;
let stickX = 0, stickZ = 0;
let padStrikePrev = false, padDashPrev = false, padPausePrev = false;
let clickStrikeT = 0;

const MOVE_LEFT = new Set(["ArrowLeft", "KeyA"]);
const MOVE_RIGHT = new Set(["ArrowRight", "KeyD"]);
const MOVE_UP = new Set(["ArrowUp", "KeyW"]);
const MOVE_DOWN = new Set(["ArrowDown", "KeyS"]);
const STRIKE_KEYS = new Set(["KeyJ", "KeyX"]);
const DASH_KEYS = new Set(["Space", "ShiftLeft", "ShiftRight", "KeyK"]);

const isTouchDevice = (() => {
  try {
    return matchMedia("(pointer: coarse)").matches || "ontouchstart" in window || navigator.maxTouchPoints > 0;
  } catch { return false; }
})();
if (isTouchDevice) document.documentElement.classList.add("touch");

window.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  if (e.code === "KeyP" || e.code === "Escape") {
    if (view === "playing") { e.preventDefault(); togglePause(true); }
    else if (view === "paused") { e.preventDefault(); togglePause(false); }
    else if (view === "settings") { e.preventDefault(); closeSettings(); }
    return;
  }
  if (STRIKE_KEYS.has(e.code) || DASH_KEYS.has(e.code) || MOVE_LEFT.has(e.code) || MOVE_RIGHT.has(e.code) || MOVE_UP.has(e.code) || MOVE_DOWN.has(e.code)) {
    if (view === "playing") e.preventDefault();
    keys.add(e.code);
  }
  if (e.code === "Enter") {
    if (view === "menu" || view === "results") startRun();
    else if (view === "paused") togglePause(false);
  }
});
window.addEventListener("keyup", (e) => { keys.delete(e.code); });
window.addEventListener("blur", () => { keys.clear(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden && view === "playing") togglePause(true);
});

// Mouse / tap on the canvas = strike while playing.
canvas.addEventListener("pointerdown", (e) => {
  if (view !== "playing") return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  e.preventDefault();
  clickStrikeT = 0.14;
  try { sound.resume(); } catch { /* ignore */ }
});

// Touch stick + buttons
(function setupTouch() {
  const stick = $("stick"), knob = $("stick-knob");
  let stickId = null, cx = 0, cy = 0, radius = 48;
  function stickStart(e) {
    if (stickId !== null) return;
    stickId = e.pointerId;
    const r = stick.getBoundingClientRect();
    cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    radius = Math.max(30, r.width * 0.36);
    try { stick.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    stickMove(e);
    e.preventDefault();
  }
  function stickMove(e) {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > radius) { dx = (dx / len) * radius; dy = (dy / len) * radius; }
    stickX = dx / radius; stickZ = dy / radius;
    if (knob) knob.style.transform = `translate(${dx}px, ${dy}px)`;
    e.preventDefault();
  }
  function stickEnd(e) {
    if (e.pointerId !== stickId) return;
    stickId = null; stickX = 0; stickZ = 0;
    if (knob) knob.style.transform = "translate(0px, 0px)";
  }
  if (stick) {
    stick.addEventListener("pointerdown", stickStart);
    stick.addEventListener("pointermove", stickMove);
    stick.addEventListener("pointerup", stickEnd);
    stick.addEventListener("pointercancel", stickEnd);
  }
  const bindHold = (el, set) => {
    if (!el) return;
    const down = (e) => { e.preventDefault(); set(true); try { sound.resume(); } catch { /* ignore */ } };
    const up = (e) => { e.preventDefault(); set(false); };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", up);
  };
  bindHold($("strike-btn"), (b) => { touchStrike = b; });
  bindHold($("dash-btn"), (b) => { touchDash = b; });
})();

function readInput(dt) {
  let mx = 0, mz = 0;
  for (const k of keys) {
    if (MOVE_LEFT.has(k)) mx -= 1;
    if (MOVE_RIGHT.has(k)) mx += 1;
    if (MOVE_UP.has(k)) mz -= 1;
    if (MOVE_DOWN.has(k)) mz += 1;
  }
  let strike = keys.has("KeyJ") || keys.has("KeyX") || touchStrike || clickStrikeT > 0;
  let dash = keys.has("Space") || keys.has("ShiftLeft") || keys.has("ShiftRight") || keys.has("KeyK") || touchDash;
  if (stickX || stickZ) { mx += stickX; mz += stickZ; }
  // gamepad
  try {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
      if (Math.hypot(ax, ay) > 0.22) { mx += ax; mz += ay; }
      const btn = (i) => pad.buttons[i] && pad.buttons[i].pressed;
      const s = btn(2), d = btn(1) || btn(5);
      if (s) strike = true;
      if (d) dash = true;
      const pause = btn(9);
      if (pause && !padPausePrev) { if (view === "playing") togglePause(true); else if (view === "paused") togglePause(false); }
      padPausePrev = pause;
      padStrikePrev = !!s; padDashPrev = !!d;
      break;
    }
  } catch { /* ignore */ }
  clickStrikeT = Math.max(0, clickStrikeT - dt);
  const l = Math.hypot(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  if (Math.abs(mx) < 0.08) mx = 0;
  if (Math.abs(mz) < 0.08) mz = 0;
  input.mx = clamp(mx, -1, 1);
  input.mz = clamp(mz, -1, 1);
  input.strike = strike;
  input.dash = dash;
}

/* ---------------- camera ---------------- */
function arenaFor(x) {
  let best = ARENAS[0];
  for (const a of ARENAS) if (a.camX <= x + 200) best = a;
  return best;
}
function cameraFor(g) {
  if (g.phase === "go") {
    const next = ARENAS[Math.min(ARENAS.length - 1, g.arenaIndex + 1)];
    return clamp(g.hero.x - 640, g.arena.camX, next.camX);
  }
  return g.arena.camX;
}

/* ---------------- HUD ---------------- */
const hud = {
  root: $("hud"), score: $("score"), timer: $("timer"), combo: $("combo"),
  hpFill: $("hp-fill"), hpNum: $("hp-num"), hpBar: document.querySelector(".hp-bar"),
  bossHud: $("boss-hud"), bossFill: $("boss-fill"), bossPhase: $("boss-phase"),
  bossBar: document.querySelector(".boss-bar"),
  wave: $("wave-banner"), go: $("go-arrow"),
};
let lastHud = {};
function setText(el, key, value) {
  if (!el) return;
  if (lastHud[key] === value) return;
  lastHud[key] = value;
  el.textContent = value;
}
function fmtTime(t) {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function updateHud(g) {
  if (!hud.root) return;
  setText(hud.score, "score", String(g.score));
  setText(hud.timer, "timer", fmtTime(g.time));
  const hpPct = clamp((g.hero.hp / g.hero.maxHp) * 100, 0, 100);
  const hpKey = String(Math.round(hpPct));
  if (lastHud.hp !== hpKey) {
    lastHud.hp = hpKey;
    if (hud.hpFill) hud.hpFill.style.width = hpPct + "%";
    if (hud.hpNum) hud.hpNum.textContent = String(Math.max(0, Math.ceil(g.hero.hp)));
    if (hud.hpBar) hud.hpBar.setAttribute("aria-valuenow", String(Math.round(hpPct)));
  }
  // combo
  const live = g.combo >= 2 && g.comboT > 0;
  const comboKey = live ? `${g.combo}|${Math.ceil(g.comboT * 10)}` : "off";
  if (lastHud.comboKey !== comboKey) {
    lastHud.comboKey = comboKey;
    if (hud.combo) {
      hud.combo.hidden = !live;
      if (live) {
        const mult = 1 + Math.min(3, Math.floor(g.combo / 6));
        hud.combo.textContent = `x${mult} COMBO · ${g.combo} ${g.combo === 1 ? "HIT" : "HITS"}`;
      }
    }
  }
  // boss
  const boss = g.boss && g.boss.hp > 0 ? g.boss : null;
  const bossShow = !!boss && !(g.phase === "win" || g.phase === "lose" || g.phase === "bossDown");
  if (hud.bossHud) hud.bossHud.hidden = !bossShow;
  if (boss) {
    const bp = clamp((boss.hp / boss.maxHp) * 100, 0, 100);
    const bKey = String(Math.round(bp));
    if (lastHud.boss !== bKey) {
      lastHud.boss = bKey;
      if (hud.bossFill) hud.bossFill.style.width = bp + "%";
      if (hud.bossBar) hud.bossBar.setAttribute("aria-valuenow", String(Math.round(bp)));
    }
    setText(hud.bossPhase, "bossPhase", (boss.phase || 1) >= 2 ? "PHASE 2" : "PHASE 1");
  }
  // go arrow
  const goShow = g.phase === "go";
  const gp = goShow ? Math.round((Math.sin(goPulse * 6) * 0.5 + 0.5) * 4) : 0;
  if (lastHud.go !== goShow) {
    lastHud.go = goShow;
    if (hud.go) hud.go.hidden = !goShow;
  }
  if (goShow && hud.go) {
    hud.go.style.transform = `translateY(${-gp}px)`;
  }
}
function showBanner(text, color) {
  if (!hud.wave || !text) return;
  hud.wave.textContent = text;
  hud.wave.classList.remove("show");
  // force restart of CSS animation
  void hud.wave.offsetWidth;
  hud.wave.classList.add("show");
  if (color) hud.wave.style.color = color;
  bannerTimer = 1.8;
}
function resetHudCache() {
  lastHud = {};
  if (hud.combo) hud.combo.hidden = true;
  if (hud.bossHud) hud.bossHud.hidden = true;
  if (hud.go) hud.go.hidden = true;
  if (hud.wave) { hud.wave.classList.remove("show"); hud.wave.textContent = ""; }
}

/* ---------------- overlays / states ---------------- */
const ui = {
  overlay: $("overlay"), results: $("results"), resScore: $("res-score"), resBest: $("res-best"), resLine: $("res-line"),
  title: $("overlay-title"), text: $("overlay-text"),
  playBtn: $("play-btn"), toMenuBtn: $("to-menu-btn"), settingsBtn: $("settings-btn"),
  pauseOverlay: $("pause-overlay"), resumeBtn: $("resume-btn"), pauseRestart: $("pause-restart-btn"),
  pauseMenu: $("pause-menu-btn"), pauseSettings: $("pause-settings-btn"), pauseTitle: $("pause-title"),
  settingsOverlay: $("settings-overlay"), settingsClose: $("settings-close-btn"),
  pauseBtn: $("pause-btn"),
  versionNote: $("version-note"),
  board: $("leaderboard"), boardSeed: $("board-seed"), boardStatus: $("board-status"), yourRank: $("your-rank"),
  nameInput: $("pilot-name"), saveName: $("save-name-btn"), nameStatus: $("name-status"),
};

function setView(next) {
  view = next;
  document.body.dataset.state = next === "settings" ? "settings" : next;
  const inMenu = next === "menu" || next === "results";
  if (ui.overlay) ui.overlay.classList.toggle("hidden", !inMenu);
  if (ui.results) ui.results.hidden = next !== "results";
  if (hud.root) hud.root.classList.toggle("hidden", !(next === "playing" || next === "paused" || next === "settings" && prevView === "paused"));
  if (ui.pauseOverlay) ui.pauseOverlay.classList.toggle("hidden", next !== "paused");
  if (ui.settingsOverlay) ui.settingsOverlay.classList.toggle("hidden", next !== "settings");
}

function configureMenu() {
  if (ui.title) ui.title.textContent = "Ready to brawl?";
  if (ui.text) ui.text.textContent = "Four arenas. One Warden. Clear every wave, then run the street.";
  if (ui.playBtn) ui.playBtn.textContent = "HIT THE STREET ▸";
  if (ui.toMenuBtn) ui.toMenuBtn.hidden = true;
}

function updateVersionNote() {
  if (ui.versionNote) {
    const extra = SKYBOUND_CHANGELOG && SKYBOUND_CHANGELOG[0] ? ` · ${SKYBOUND_CHANGELOG[0].v}` : "";
    ui.versionNote.textContent = `v${SKYBOUND_VERSION}${extra ? "" : ""}`;
  }
}

/* ---------------- run flow ---------------- */
function startRun() {
  seed = dailySeed();
  game = createGame(seed);
  ended = false;
  elapsed = 0;
  goPulse = 0;
  bannerTimer = 0;
  fx.reset();
  resetHudCache();
  if (ui.pauseOverlay) ui.pauseOverlay.classList.add("hidden");
  if (ui.settingsOverlay) ui.settingsOverlay.classList.add("hidden");
  setView("playing");
  configureMenu();
  try { sound.resume(); sound.play("ui"); sound.startMusic(); } catch { /* ignore */ }
  if (online) { try { online.beginRun(); } catch { /* ignore */ } }
}

function togglePause(on) {
  if (on) {
    if (view !== "playing" || !game || game.over) return;
    setView("paused");
    try { sound.pauseMusic(true); sound.play("pause"); } catch { /* ignore */ }
  } else {
    if (view !== "paused") return;
    setView("playing");
    try { sound.pauseMusic(false); sound.play("ui"); } catch { /* ignore */ }
  }
}

function openSettings(from) {
  if (view === "settings") return;
  prevView = from || view;
  setView("settings");
  try { sound.resume(); sound.play("ui"); } catch { /* ignore */ }
}
function closeSettings() {
  if (view !== "settings") return;
  if (prevView === "paused") setView("paused"); else setView("menu");
  try { sound.play("ui"); } catch { /* ignore */ }
}

function finishRun(result) {
  if (ended) return;
  ended = true;
  const won = !!(result && (result.won || result.won === undefined && game.phase === "win"));
  const score = (result && result.score) || game.score;
  const time = (result && result.time) || game.time;
  if (score > (meta.best || 0)) { meta.best = score; saveMeta(meta); }
  if (ui.resScore) ui.resScore.textContent = String(score);
  if (ui.resBest) ui.resBest.textContent = `BEST ${meta.best || 0}`;
  if (ui.resLine) {
    ui.resLine.textContent = `${won ? "WARDEN DOWN — CITY SAVED" : "KNOCKED OUT"} · ${fmtTime(time)} · ${game.bestCombo || 0} HIT COMBO`;
  }
  if (ui.title) ui.title.textContent = won ? "CITY SAVED!" : "KNOCKED OUT!";
  if (ui.text) ui.text.textContent = won ? "The street belongs to Nova. For now." : "Get up, hero. The street is still waiting.";
  if (ui.playBtn) ui.playBtn.textContent = "AGAIN ↻";
  if (ui.toMenuBtn) ui.toMenuBtn.hidden = false;
  setView("results");
  try {
    sound.stopMusic();
    sound.play(won ? "win" : "lose");
  } catch { /* ignore */ }
  if (online) {
    try {
      if (online.pilotName) online.flushRun({ score, seconds: time });
    } catch { /* ignore */ }
  }
  loadBoard();
}

/* ---------------- leaderboard ---------------- */
function renderBoard(entries, reason) {
  if (!ui.board) return;
  ui.board.innerHTML = "";
  if (!entries || !entries.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = reason === "offline" ? "Offline — the board is dark tonight." : "Be the first legend on today's board…";
    ui.board.append(li);
    return;
  }
  for (const e of entries) {
    const li = document.createElement("li");
    const r = document.createElement("span"); r.className = "b-rank"; r.textContent = `#${e.rank}`;
    const n = document.createElement("span"); n.className = "b-name"; n.textContent = e.name || "NOVA";
    const s = document.createElement("span"); s.className = "b-score"; s.textContent = String(e.score);
    li.append(r, n, s);
    ui.board.append(li);
  }
}
async function loadBoard() {
  if (!ui.board) return;
  if (ui.boardSeed) ui.boardSeed.textContent = `SEED ${dailySeed()}`;
  if (!online) {
    renderBoard([], "offline");
    if (ui.boardStatus) ui.boardStatus.textContent = "Leaderboard unavailable";
    return;
  }
  if (ui.boardStatus) ui.boardStatus.textContent = "Loading today's board…";
  let res = null;
  try { res = await online.fetchLeaderboard({ limit: 5 }); } catch { res = null; }
  if (!res || !res.ok) {
    renderBoard([], "offline");
    if (ui.boardStatus) ui.boardStatus.textContent = (res && res.message) || "Board unavailable";
    return;
  }
  renderBoard(res.entries || [], null);
  if (ui.boardStatus) {
    ui.boardStatus.textContent = (res.entries && res.entries.length) ? `Top ${Math.min(5, res.entries.length)} · ${res.seed}` : `Seed ${res.seed}`;
  }
  if (ui.yourRank) {
    const name = online.pilotName;
    const idx = name ? (res.entries || []).findIndex((e) => (e.name || "").toLowerCase() === name.toLowerCase()) : -1;
    ui.yourRank.hidden = idx < 0;
    if (idx >= 0) ui.yourRank.textContent = `You're #${res.entries[idx].rank} today, ${name}.`;
  }
}

/* ---------------- events → audio / fx / banners ---------------- */
const SFX_BY_TYPE = {
  hurt: "hurt", dash: "dash", spawn: "spawn", throw: "bottleThrow",
  bottleHit: "bottleBreak", bottleBreak: "bottleBreak", ko: "ko",
  waveClear: "waveClear", arenaClear: "arenaClear", go: "go",
  bossIntro: "bossIntro", bossWindup: "bossWindup", bossSlam: "bossSlam",
  bossChargeStart: "bossCharge", bossWallHit: "bossWall", bossPhase: "bossPhase",
  bossDown: "bossDown", win: "win", lose: "lose",
};
function handleEvents(g) {
  const evs = typeof g.drainEvents === "function" ? g.drainEvents() : [];
  for (const ev of evs) {
    if (!ev || !ev.type) continue;
    try { fx.handle(ev, { hero: g.hero }); } catch (err) { console.warn("fx.handle", err); }
    let sfx = SFX_BY_TYPE[ev.type];
    if (ev.type === "swing") sfx = ev.stage === 2 ? "upper" : ev.stage === 1 ? "cross" : "jab";
    else if (ev.type === "hit") sfx = ev.heavy || ev.ko ? "heavyHit" : "hit";
    if (sfx) { try { sound.play(sfx); } catch { /* ignore */ } }

    switch (ev.type) {
      case "arenaStart": showBanner(ev.name || "FIGHT!", "var(--yellow)"); break;
      case "waveClear": showBanner(ev.wave < 0 ? "WAVE CLEAR" : "NEXT WAVE", "var(--yellow)"); break;
      case "go": showBanner("GO!", "var(--teal)"); break;
      case "bossIntro": showBanner("THE WARDEN", "var(--red)"); break;
      case "bossPhase": showBanner("PHASE 2", "var(--red)"); break;
      case "bossDown": showBanner("WARDEN DOWN!", "var(--yellow)"); break;
      case "win": finishRun(ev); break;
      case "lose": finishRun({ won: false, score: ev.score ?? g.score, time: ev.time ?? g.time }); break;
      default: break;
    }
  }
}

/* ---------------- drawing ---------------- */
function drawScene(g, camX, t, o) {
  const o2 = { ...o, hero: g.hero };
  street.draw(ctx, camX, t, o2);
  const drawList = [];
  if (g.hero) drawList.push(g.hero);
  for (const e of g.enemies || []) if (e && e.state !== "dead") drawList.push(e);
  drawList.sort((a, b) => (a.z || 0) - (b.z || 0));
  for (const ent of drawList) {
    const z = clamp(ent.z || 0, 0, 100);
    const sx = ent.x - camX;
    const groundY = GROUND_BASE + z * GROUND_ZSCALE;
    const scale = SCALE_BASE + z * SCALE_Z;
    ctx.save();
    ctx.translate(sx, groundY);
    ctx.scale(scale * (ent.facing >= 0 ? 1 : -1), scale);
    drawFighter(ctx, ent, t);
    ctx.restore();
  }
  drawProjectiles(g, camX);
  fx.draw(ctx, camX, t, o);
  if (typeof street.drawForeground === "function") street.drawForeground(ctx, camX, t, o2);
  fx.drawOverlay(ctx, t, o);
}
function drawProjectiles(g, camX) {
  for (const p of g.projectiles || []) {
    const sx = p.x - camX;
    const y = GROUND_BASE + (p.z || 0) * GROUND_ZSCALE;
    if (sx < -60 || sx > VIEW_W + 60) continue;
    ctx.save();
    ctx.translate(sx, y);
    if (p.kind === "shock") {
      const h = (p.ttl || 0.4);
      ctx.strokeStyle = "#ffcf1f"; ctx.lineWidth = 7; ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.ellipse(0, -8, 26 + Math.sin((p.t || 0) * 20) * 4, 20, 0, Math.PI, 0);
      ctx.stroke();
      ctx.strokeStyle = "#171310"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(0, -8, 34, 28, 0, Math.PI, 0); ctx.stroke();
      void h;
    } else {
      // bottle: small spin while flying, carried around chest height
      const spin = (p.x * 0.05) * (p.dir || 1);
      const lift = Math.sin(clamp(((p.x % 200) + 200) % 200 / 200, 0, 1) * Math.PI) * 26;
      ctx.translate(0, -46 - lift);
      ctx.rotate(spin);
      ctx.fillStyle = "#2f8f3f"; ctx.strokeStyle = "#171310"; ctx.lineWidth = 3; ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.roundRect(-12, -5, 20, 10, 4);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#171310";
      ctx.beginPath(); ctx.roundRect(8, -3, 9, 6, 2); ctx.fill();
      ctx.strokeStyle = "#fffaf0"; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-8, -2); ctx.lineTo(3, -2); ctx.stroke();
    }
    ctx.restore();
  }
}

/* ---------------- attract mode backdrop ---------------- */
function drawAttract(dt, t) {
  attract.t += dt;
  attract.cam = 320 + Math.sin(t * 0.12) * 230;
  const o = opts();
  street.draw(ctx, attract.cam, t, { ...o, hero: attract.hero });
  attract.hero.actionT += dt;
  attract.hero.runPhase = (attract.hero.runPhase + dt * 0.0) % 1;
  const list = [attract.hero, ...attract.foes].sort((a, b) => a.z - b.z);
  for (const ent of list) {
    const z = clamp(ent.z, 0, 100);
    const sx = ent.x - attract.cam;
    if (sx < -160 || sx > VIEW_W + 160) continue;
    const groundY = GROUND_BASE + z * GROUND_ZSCALE;
    const scale = SCALE_BASE + z * SCALE_Z;
    ctx.save();
    ctx.translate(sx, groundY);
    ctx.scale(scale * (ent.facing >= 0 ? 1 : -1), scale);
    drawFighter(ctx, ent, t);
    ctx.restore();
  }
  attract.fx.update(dt, attract.cam);
  attract.fx.draw(ctx, attract.cam, t, o);
  if (typeof street.drawForeground === "function") street.drawForeground(ctx, attract.cam, t, o);
}

/* ---------------- main loop ---------------- */
let lastNow = performance.now();
let acc = 0;
let clockT = 0;
// Portrait phones show the CSS rotate gate over the canvas; freeze the sim
// while it is up so Nova is never left fighting behind a "rotate" poster.
const portraitGate = typeof matchMedia === "function" ? matchMedia("(orientation: portrait) and (pointer: coarse)") : { matches: false };
function frame(now) {
  const rawDt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;
  clockT += rawDt;
  const o = opts();
  const gated = !!portraitGate.matches;

  if (view === "playing" && game && !gated) {
    acc += rawDt;
    let steps = 0;
    readInput(rawDt);
    while (acc >= STEP && steps < 5) {
      game.update(STEP, input);
      acc -= STEP;
      steps++;
      elapsed += STEP;
    }
    if (steps === 5) acc = 0;
    handleEvents(game);
    goPulse += rawDt;
    updateHud(game);
    // end screens (safety net if events were missed)
    if ((game.phase === "win" || game.phase === "lose") && !ended) {
      finishRun(game.result || { won: game.phase === "win", score: game.score, time: game.time });
    }
  }
  if (view === "paused" || view === "settings") goPulse += rawDt;

  const camX = game ? cameraFor(game) : 0;
  if (game && (view === "playing" || view === "paused" || view === "settings" && prevView === "paused")) {
    fx.update(rawDt, camX);
  }
  // clear
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = o.highContrast ? "#000" : "#f7efdc";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  let shx = 0, shy = 0;
  if (game && view !== "menu" && view !== "results") {
    const s = o.reducedMotion ? 0 : fx.shake || 0;
    shx = (Math.random() * 2 - 1) * s;
    shy = (Math.random() * 2 - 1) * s * 0.6;
  }
  shakeX += (shx - shakeX) * 0.6;
  shakeY += (shy - shakeY) * 0.6;
  ctx.save();
  if (shakeX || shakeY) ctx.translate(shakeX, shakeY);
  if ((view === "menu" || view === "results") || !game) {
    // attract backdrop behind the cover (dimmed slightly by CSS overlay)
    drawAttract(rawDt, clockT);
  } else {
    drawScene(game, camX, clockT, o);
  }
  ctx.restore();

  requestAnimationFrame(frame);
}

/* ---------------- wiring ---------------- */
function wireUI() {
  const on = (el, ev, fn) => { if (el) el.addEventListener(ev, fn); };
  on(ui.playBtn, "click", () => { try { sound.resume(); } catch { /* ignore */ } startRun(); });
  on(ui.toMenuBtn, "click", () => { setView("menu"); configureMenu(); try { sound.resume(); sound.play("ui"); sound.stopMusic(); } catch { /* ignore */ } loadBoard(); });
  on(ui.settingsBtn, "click", () => openSettings("menu"));
  on(ui.pauseSettings, "click", () => openSettings("paused"));
  on(ui.settingsClose, "click", () => closeSettings());
  on(ui.resumeBtn, "click", () => togglePause(false));
  on(ui.pauseBtn, "click", () => { if (view === "playing") togglePause(true); });
  on(ui.pauseRestart, "click", () => { setView("playing"); startRun(); });
  on(ui.pauseMenu, "click", () => {
    if (ui.pauseOverlay) ui.pauseOverlay.classList.add("hidden");
    setView("menu"); configureMenu();
    try { sound.pauseMusic(false); sound.stopMusic(); sound.play("ui"); } catch { /* ignore */ }
    loadBoard();
  });
  on(ui.saveName, "click", () => {
    const val = (ui.nameInput && ui.nameInput.value) || "";
    if (online) {
      const name = online.setPilotName(val);
      if (ui.nameStatus) ui.nameStatus.textContent = name ? `Saved — ${name}` : "Pick a hero name first.";
      try { sound.resume(); sound.play("ui"); } catch { /* ignore */ }
    }
  });
  on(ui.nameInput, "keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if (ui.saveName) ui.saveName.click(); } });
}

function boot() {
  buildSettingsUI();
  applySettings();
  updateVersionNote();
  if (online && ui.nameInput) {
    try { ui.nameInput.value = online.pilotName || ""; } catch { /* ignore */ }
  }
  wireUI();
  setView("menu");
  configureMenu();
  loadBoard();
  // debug / test hook (read-only-ish): lets the harness inspect state
  try {
    window.__skybound = {
      get view() { return view; },
      get game() { return game; },
      startRun, finishRun,
      get meta() { return meta; },
      get fx() { return fx; },
      sound,
    };
  } catch { /* ignore */ }
  requestAnimationFrame((t) => { lastNow = t; requestAnimationFrame(frame); });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
