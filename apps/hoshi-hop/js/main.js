import { createWorld, OUT_FLOATS, EVENT_OFF, EVENT_STRIDE } from "./world.js";
import { createHoshi } from "./hoshi.js";
import { GloomFx } from "./particles.js";
import { unlockAudio, playSfx } from "./audio.js";

const $ = (id) => document.getElementById(id);

const canvas = $("scene");
const loading = $("loading");
const loadingFill = $("loading-fill");
const loadingTitle = $("loading-title");
const loadingSub = $("loading-sub");
const hint = $("hint");
const clearEl = $("clear");
const clearTitle = $("clear-title");
const clearSub = $("clear-sub");
const hud = $("hud");
const pipsEl = $("pips");
const lanternBox = $("lantern-box");
const waveLabel = $("wave-label");
const waveState = $("wave-state");
const threatFill = $("threat-fill");
const scoreEl = $("score");
const comboEl = $("combo");
const seedEl = $("seed");
const levelNum = $("level-num");
const xpFill = $("xp-fill");
const xpText = $("xp-text");
const banner = $("banner");
const bannerTitle = $("banner-title");
const bannerSub = $("banner-sub");
const comboCallout = $("combo-callout");
const touchEl = $("touch");
const rotateHint = $("rotate-hint");
const draftEl = $("draft");
const draftLevel = $("draft-level");
const skillBtns = [0, 1, 2].map((i) => $(`skill-btn-${i}`));
const skillLvs = [0, 1, 2].map((i) => $(`skill-lv-${i}`));
const skillCds = [0, 1, 2].map((i) => $(`skill-cd-${i}`));
const pickCards = [0, 1, 2].map((i) => document.querySelector(`.pick[data-pick="${i}"]`));
const pickUi = [0, 1, 2].map((i) => ({
  glyph: $(`pick-glyph-${i}`), tag: $(`pick-tag-${i}`), name: $(`pick-name-${i}`),
  desc: $(`pick-desc-${i}`), lv: $(`pick-lv-${i}`),
}));
const coarsePointer = window.matchMedia("(hover: none), (pointer: coarse)").matches;

const EV_STOMP = 1, EV_JUMP = 2, EV_JUMP2 = 3, EV_LAND = 4, EV_SPRING = 5, EV_LANTERN = 7;
const EV_WAVE_START = 8, EV_WAVE_CLEAR = 9, EV_WIN = 10, EV_LOSE = 11, EV_RESPAWN = 12, EV_SPLIT = 13;
const EV_CRESCENT = 14, EV_FOXFIRE = 15, EV_BELL = 16, EV_MOTE = 17, EV_LEVELUP = 18;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad6 = (n) => String(n).padStart(6, "0");
const fmtTime = (sec) => {
  const t = Math.max(0, Math.floor(sec));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

// Upgrade cards (matches UP_* ids in src/main.blood).
const UPGRADES = {
  0: {
    name: "Crescent Slash", glyph: "☾", tag: "Skill", color: "#d9c8ff",
    desc: (lv) => `Forward arc · 1 dmg · ${(2.5 - 0.25 * (lv - 1)).toFixed(2)}s cooldown, ${(2.0 + 0.3 * (lv - 1)).toFixed(1)}m reach.`,
  },
  1: {
    name: "Foxfire", glyph: "✦", tag: "Skill", color: "#9fe8ff",
    desc: (lv) => lv === 1
      ? "Unlock · 2 seeking wisps for 1 dmg each · 3.80s cooldown."
      : `${1 + lv} seeking wisps for 1 dmg each · ${(3.8 - 0.35 * (lv - 1)).toFixed(2)}s cooldown.`,
  },
  2: {
    name: "Spirit Bell", glyph: "♪", tag: "Skill", color: "#ffd98a",
    desc: (lv) => lv === 1
      ? "Unlock · Stun nearby foes for 1.10s · 8.50s cooldown · no damage."
      : `Stun for ${(1.1 + 0.15 * (lv - 1)).toFixed(2)}s in a ${(2.0 + 0.3 * (lv - 1)).toFixed(1)}m ring · ${(8.5 - 0.8 * (lv - 1)).toFixed(2)}s cooldown.`,
  },
  3: {
    name: "Heavy Stomp", glyph: "◈", tag: "Stomp", color: "#ffb199",
    desc: (lv) => `Stomp shockwave reaches ${(1.25 + 0.13 * (lv - 1)).toFixed(2)}m. Primary stomp still hits for 2.`,
  },
  4: {
    name: "Fleet Step", glyph: "»", tag: "Passive", color: "#b8f2dc",
    desc: (lv) => `Move ${6 * lv}% faster across every island.`,
  },
  5: {
    name: "Soul Magnet", glyph: "◎", tag: "Passive", color: "#c6a8ff",
    desc: (lv) => `Soul motes drift in from ${(1.0 + 0.5 * lv).toFixed(1)}m away.`,
  },
  6: {
    name: "Lantern Ward", glyph: "✚", tag: "Passive", color: "#ff9a5c",
    desc: (lv) => `Lantern +1 light and restores 1. (${lv} bonus light in total.)`,
  },
  7: {
    name: "Quickening", glyph: "⟳", tag: "Passive", color: "#ffc0d8",
    desc: (lv) => `All skill cooldowns ${8 * lv}% shorter.`,
  },
};
const UP_MAX = { 0: 3, 1: 3, 2: 3, 3: 2, 4: 2, 5: 2, 6: 2, 7: 2 };

const params = new URLSearchParams(location.search);
const fixedSeed = params.has("seed") ? (Number(params.get("seed")) >>> 0) || 1 : null;
const wantStress = params.get("stress") === "1";

function freshSeed() {
  if (fixedSeed !== null) return fixedSeed;
  return (Math.floor(1000 + Math.random() * 989000) >>> 0);
}

// ---------------------------------------------------------------- input state

const keys = new Set();
const pressed = new Set();
const touch = { left: false, right: false, jump: false, jumpPressed: false };
const skillEdges = [false, false, false];
let padPrev = { jump: false, sk: [false, false, false], restart: false };
let hintHidden = false;
let draftOpen = false;

function hideHint() {
  if (hintHidden) return;
  hintHidden = true;
  hint.classList.add("hide");
}

window.addEventListener("keydown", (e) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  unlockAudio();
  hideHint();
  if (!e.repeat) pressed.add(e.code);
  keys.add(e.code);
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => {
  keys.clear();
  touch.left = false; touch.right = false; touch.jump = false;
  padPrev = { jump: false, sk: [false, false, false], restart: false };
  for (const b of touchEl.querySelectorAll(".tbtn")) b.classList.remove("down");
});

function bindTouchButtons() {
  for (const btn of touchEl.querySelectorAll(".tbtn")) {
    const act = btn.dataset.act;
    const down = (e) => {
      e.preventDefault();
      unlockAudio();
      hideHint();
      btn.classList.add("down");
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (act === "left") touch.left = true;
      else if (act === "right") touch.right = true;
      else if (act === "jump") { touch.jump = true; touch.jumpPressed = true; }
    };
    const up = (e) => {
      e.preventDefault();
      btn.classList.remove("down");
      if (act === "left") touch.left = false;
      else if (act === "right") touch.right = false;
      else if (act === "jump") touch.jump = false;
    };
    btn.addEventListener("pointerdown", down);
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointercancel", up);
    btn.addEventListener("lostpointercapture", up);
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  // Skill chips double as the touch skill buttons.
  for (let i = 0; i < skillBtns.length; i++) {
    const btn = skillBtns[i];
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      unlockAudio();
      hideHint();
      if (!btn.classList.contains("locked") && !draftOpen && !finishVisible) skillEdges[i] = true;
    });
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  for (let i = 0; i < pickCards.length; i++) {
    pickCards[i].addEventListener("click", (e) => {
      e.preventDefault();
      unlockAudio();
      pickCard(i);
    });
  }
}

function readGamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let pad = null;
  for (const p of pads) { if (p && p.connected) { pad = p; break; } }
  const empty = { axis: 0, jumpHeld: false, jumpPressed: false, sk: [false, false, false], restart: false };
  if (!pad) {
    padPrev = { jump: false, sk: [false, false, false], restart: false };
    return empty;
  }
  const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
  const jumpHeld = b(0) || b(12);
  const skHeld = [b(2) || b(4), b(1) || b(5), b(3) || b(7)];
  const restartHeld = b(9) || b(8);
  const rawAxis = pad.axes[0] || 0;
  const dpad = (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
  const axis = Math.abs(rawAxis) > 0.22 ? rawAxis : dpad;
  const out = {
    axis: clamp(axis, -1, 1),
    jumpHeld,
    jumpPressed: jumpHeld && !padPrev.jump,
    sk: [skHeld[0] && !padPrev.sk[0], skHeld[1] && !padPrev.sk[1], skHeld[2] && !padPrev.sk[2]],
    restart: restartHeld && !padPrev.restart,
  };
  padPrev = { jump: jumpHeld, sk: skHeld, restart: restartHeld };
  return out;
}

// ---------------------------------------------------------------- boot

const query = { seed: fixedSeed, stress: wantStress };
let world, hoshi, fx, core, handle, outPtr, f32, memoryRef;
let currentSeed = query.seed ?? freshSeed();
let stressMode = query.stress;
let elapsed = 0;
let finishType = null;
let finishAt = 0;
let finishVisible = false;
let ready = false;
let pipsBuilt = -1;

const hudCache = {
  hp: -1, score: -1, wave: -1, waveActive: null, combo: -1, mult: -1, level: -1, xp: -1, xpNext: -1,
  waveLabel: "", waveState: "", seed: -1, threat: -1,
};
let prevHp = -1;
let prevCombo = -1;
let calloutUntil = 0;
let bannerUntil = 0;

function currentSnapshot() {
  return f32;
}

function setLoading(frac, title, sub) {
  loadingFill.style.width = `${Math.round(clamp(frac, 0, 1) * 100)}%`;
  if (title) loadingTitle.textContent = title;
  if (sub) loadingSub.textContent = sub;
}

function failBoot(err) {
  console.error(err);
  loading.classList.remove("done");
  loadingTitle.textContent = "The night will not lift";
  loadingSub.textContent = (err && err.message ? err.message : "Could not start Gloomfall.") + " — WebGL 2 and WebAssembly are required.";
  loadingFill.style.width = "0%";
}

async function loadCore() {
  const res = await fetch(new URL("../game.wasm", import.meta.url));
  if (!res.ok) throw new Error(`game.wasm: HTTP ${res.status}`);
  const bytes = await res.arrayBuffer();
  const { instance, module } = await WebAssembly.instantiate(bytes, {});
  const imports = WebAssembly.Module.imports(module);
  if (imports.length) throw new Error("Unexpected Blood WASM imports: " + imports.map((i) => i.module + "." + i.name).join(", "));
  const ex = instance.exports;
  if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
  if (typeof ex.blood_alloc !== "function") throw new Error("Blood core is missing blood_alloc");
  const ptr = ex.blood_alloc(OUT_FLOATS * 4, 16) >>> 0;
  if (!ptr) throw new Error("Blood core could not allocate the snapshot buffer");
  const h = ex.gf_new(1);
  if (!h) throw new Error("Blood core could not allocate game state");
  return { exports: ex, handle: h, outPtr: ptr };
}

function refreshView() {
  if (!f32 || f32.buffer !== memoryRef.buffer) {
    f32 = new Float32Array(memoryRef.buffer, outPtr, OUT_FLOATS);
  }
}

function tickCore(move, jumpHeld, jumpPressed, skillBits, dt) {
  core.gf_tick(handle, move, jumpHeld ? 1 : 0, jumpPressed ? 1 : 0, skillBits, dt, outPtr, OUT_FLOATS);
  refreshView();
}

function syncPips(hp, hpMax) {
  if (pipsBuilt !== hpMax) {
    pipsEl.innerHTML = "";
    for (let i = 0; i < hpMax; i++) {
      const s = document.createElement("span");
      s.className = "pip";
      pipsEl.appendChild(s);
    }
    pipsBuilt = hpMax;
    prevHp = -1;
  }
  const pips = pipsEl.children;
  for (let i = 0; i < pips.length; i++) {
    pips[i].classList.toggle("lost", i >= hp);
  }
}

function formatBanner(title, sub, duration = 1700) {
  bannerTitle.textContent = title;
  bannerSub.textContent = sub;
  banner.classList.add("show");
  bannerUntil = performance.now() + duration;
}

function showCombo(n) {
  comboCallout.textContent = n >= 8 ? `COMBO ×${n}` : `×${n} combo`;
  comboCallout.classList.toggle("big", n >= 8);
  comboCallout.classList.add("show");
  calloutUntil = performance.now() + 760;
}

function clearRunUi() {
  finishType = null;
  finishAt = 0;
  finishVisible = false;
  closeDraft();
  clearEl.classList.remove("show", "lose");
  hud.classList.remove("dim");
  comboCallout.classList.remove("show");
  banner.classList.remove("show");
  pipsBuilt = -1;
  prevHp = -1;
  prevCombo = -1;
  for (const k of Object.keys(hudCache)) {
    hudCache[k] = typeof hudCache[k] === "string" ? "" : -1;
  }
  hudCache.waveActive = null;
  // Start the skill grammar fresh.
  for (let i = 0; i < 3; i++) {
    const locked = i > 0;
    skillBtns[i].classList.toggle("locked", locked);
    skillBtns[i].classList.remove("cooling");
    skillBtns[i].style.setProperty("--cd", "0");
    skillCds[i].textContent = "";
    skillLvs[i].textContent = locked ? "Locked" : "Lv 1";
  }
}

function startRun(seed, stress = false) {
  currentSeed = (seed >>> 0) || 1;
  stressMode = stress;
  keys.clear();
  pressed.clear();
  touch.left = false; touch.right = false; touch.jump = false; touch.jumpPressed = false;
  skillEdges[0] = false; skillEdges[1] = false; skillEdges[2] = false;
  padPrev = { jump: false, sk: [false, false, false], restart: false };
  for (const b of touchEl.querySelectorAll(".tbtn")) b.classList.remove("down");

  core.gf_reset(handle, currentSeed);
  if (stressMode) core.gf_debug_wave(handle, 2, 1);
  tickCore(0, false, false, false, 0);
  clearRunUi();
  hoshi.reset();
  fx.clear();
  world.bounceSpringReset();
  seedEl.textContent = `seed ${pad6(currentSeed)}`;
  if (stressMode) {
    formatBanner("Gloomtide", "720-Gloomling stress test", 2400);
  } else {
    formatBanner("Nightfall", "Guard the eclipse lantern", 1900);
  }
}

function showFinish(kind) {
  const s = currentSnapshot();
  finishVisible = true;
  finishType = kind;
  closeDraft();
  clearEl.classList.toggle("lose", kind === "lose");
  clearTitle.textContent = kind === "win" ? "Nightfall Survived!" : "The Lantern Went Out";
  clearSub.textContent = kind === "win"
    ? "The eclipse lantern still burns. Hoshi holds the shrine until dawn."
    : "The Gloomlings snuffed the eclipse lantern — but the night can be retried.";
  $("final-score").textContent = Math.round(s[14]).toLocaleString("en-US");
  $("final-kills").textContent = Math.round(s[21]).toLocaleString("en-US");
  $("final-level").textContent = `${s[20] | 0}`;
  $("final-combo").textContent = `×${Math.max(1, s[17] | 0)}`;
  const hp = s[11] | 0;
  const hpMax = s[12] | 0;
  const extra = kind === "win" ? ` · Lantern ${hp}/${hpMax}` : ` · Peak swarm ${s[10] | 0}`;
  $("final-meta").textContent = `Seed ${pad6(currentSeed)} · ${fmtTime(s[1])} · Wave ${Math.min(3, (s[2] | 0) + 1)}${extra}`;
  clearEl.classList.add("show");
  hud.classList.add("dim");
  comboCallout.classList.remove("show");
}

function showBannerForWave(wave) {
  if (wave === 1) formatBanner("Wave 1", "Gloomlings wake", 1700);
  else if (wave === 2) formatBanner("Wave 2", "The swarm thickens", 1700);
  else formatBanner("Wave 3", "Gloomtide", 1900);
}

// ---------------------------------------------------------------- draft

function openDraft(s) {
  if (draftOpen) return;
  draftOpen = true;
  const offers = [s[59] | 0, s[60] | 0, s[61] | 0];
  const levels = [s[45], s[46], s[47], s[48], s[49], s[50], s[51], s[52]].map((v) => v | 0);
  draftLevel.textContent = `${s[20] | 0}`;
  let firstEnabled = -1;
  for (let i = 0; i < 3; i++) {
    const id = offers[i];
    const card = pickCards[i];
    const ui = pickUi[i];
    const info = UPGRADES[id];
    if (!info || id < 0) {
      card.classList.add("unavailable");
      card.disabled = true;
      ui.name.textContent = "—";
      ui.desc.textContent = "";
      ui.lv.textContent = "";
      continue;
    }
    card.classList.remove("unavailable");
    card.disabled = false;
    if (firstEnabled < 0) firstEnabled = i;
    const cur = levels[id] || 0;
    const nextLv = cur + 1;
    ui.glyph.textContent = info.glyph;
    ui.glyph.style.color = info.color;
    ui.tag.textContent = info.tag;
    ui.name.textContent = info.name;
    ui.desc.textContent = info.desc(nextLv);
    ui.lv.textContent = cur <= 0 ? "New · Lv 1" : `Lv ${cur} → ${nextLv}`;
    card.setAttribute("aria-label", `Choose ${info.name}, ${ui.lv.textContent}. ${ui.desc.textContent}`);
  }
  draftEl.classList.add("show");
  draftEl.setAttribute("aria-hidden", "false");
  if (firstEnabled >= 0) {
    try { pickCards[firstEnabled].focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  }
}

function closeDraft() {
  if (!draftEl) return;
  draftOpen = false;
  draftEl.classList.remove("show");
  draftEl.setAttribute("aria-hidden", "true");
}

function pickCard(idx) {
  if (!draftOpen || idx < 0 || idx > 2) return;
  const s = currentSnapshot();
  if (!s || (s[0] | 0) !== 3) { closeDraft(); return; }
  const offers = [s[59] | 0, s[60] | 0, s[61] | 0];
  if (offers[idx] < 0) return;
  core.gf_pick(handle, idx);
  playSfx("pickcard", 0.72);
  closeDraft();
  // Refresh the snapshot immediately (dt 0: no simulation time passes).
  tickCore(0, false, false, 0, 0);
}

// ---------------------------------------------------------------- events

function handleEvents(s, now) {
  const count = Math.min(96, s[44] | 0);
  let foxPlayed = false;
  let motePlayed = false;
  for (let i = 0; i < count; i++) {
    const b = EVENT_OFF + i * EVENT_STRIDE;
    const typ = s[b] | 0;
    const a = s[b + 1], bb = s[b + 2], c = s[b + 3], d = s[b + 4], e = s[b + 5];
    if (typ === EV_STOMP) {
      fx.stompHit(a, bb, c, e);
      world.addShake(Math.min(0.36, 0.12 + c * 0.05 + e * 0.015));
      playSfx("stomp", 0.62, 0.94 + Math.min(0.35, (s[15] | 0) * 0.02));
      hoshi.impulse(-3.4);
    } else if (typ === EV_JUMP) {
      fx.jumpDust(a, bb);
      playSfx("jump", 0.55);
      hoshi.impulse(-4.2);
    } else if (typ === EV_JUMP2) {
      fx.doubleJump(a, bb);
      playSfx("jump2", 0.6);
      hoshi.twirl();
      world.addShake(0.05);
    } else if (typ === EV_LAND) {
      fx.landDust(a, bb, c);
      playSfx("land", Math.min(0.6, 0.24 + c * 0.025));
      hoshi.impulse(clamp(0.6 + c * 0.3, 0.6, 4.4));
      world.addShake(Math.min(0.16, c * 0.007));
    } else if (typ === EV_SPRING) {
      fx.springBurst(a, bb);
      world.bounceSpringAt(a, bb);
      playSfx("spring", 0.68);
      hoshi.impulse(-3.6);
      world.addShake(0.1);
    } else if (typ === EV_LANTERN) {
      world.noteLanternHit();
      fx.lanternHit(bb, c);
      playSfx("lantern", 0.85);
      world.addShake(0.34);
      lanternBox.classList.remove("hurt");
      void lanternBox.offsetWidth;
      lanternBox.classList.add("hurt");
    } else if (typ === EV_WAVE_START) {
      showBannerForWave(a | 0);
      playSfx("wave", 0.62);
    } else if (typ === EV_WAVE_CLEAR) {
      formatBanner("Wave cleared!", "Catch your breath", 1500);
      playSfx("cleared", 0.68);
      fx.rings.spawn(0, 1.2, 0.6, 5.2, 0.9, 0xffc46a, 0.6, 0.12);
    } else if (typ === EV_WIN) {
      finishType = "win";
      finishAt = now + 900;
      fx.winBurst(0, 0);
      playSfx("win", 0.85);
      world.addShake(0.2);
    } else if (typ === EV_LOSE) {
      finishType = "lose";
      finishAt = now + 850;
      fx.loseBurst(0, 0);
      playSfx("lose", 0.85);
      world.addShake(0.42);
    } else if (typ === EV_RESPAWN) {
      fx.respawnPuff(a, bb);
      playSfx("respawn", 0.55);
    } else if (typ === EV_SPLIT) {
      fx.banishPuff(a, bb);
    } else if (typ === EV_CRESCENT) {
      fx.crescent(a, bb, c < 0 ? -1 : 1, d, e);
      world.addShake(0.1 + Math.min(0.16, e * 0.02));
      playSfx("crescent", 0.62, 0.96 + Math.min(0.18, (s[15] | 0) * 0.012));
      hoshi.impulse(-2.0);
    } else if (typ === EV_FOXFIRE) {
      fx.foxfire(a, bb, c > 0.5, d, e);
      foxPlayed = true;
    } else if (typ === EV_BELL) {
      fx.bell(a, bb, c, d);
      playSfx("bell", 0.62, 0.98);
      world.addShake(0.14);
      hoshi.impulse(-1.6);
    } else if (typ === EV_MOTE) {
      fx.mote(a, bb, c);
      motePlayed = true;
    } else if (typ === EV_LEVELUP) {
      fx.levelUp(s[36], s[37]);
      playSfx("levelup", 0.72);
      hoshi.impulse(-2.6);
    }
  }
  if (foxPlayed) playSfx("foxfire", 0.5, 0.96 + Math.random() * 0.1);
  if (motePlayed) playSfx("pick", 0.42, 1.0 + Math.min(0.45, (s[15] | 0) * 0.02));
}

// ---------------------------------------------------------------- HUD

function updateHud(s, now) {
  const hp = s[11] | 0;
  const hpMax = Math.max(1, s[12] | 0);
  if (hp !== hudCache.hp || hpMax !== pipsBuilt) {
    hudCache.hp = hp;
    syncPips(hp, hpMax);
  }
  const score = Math.round(s[14]);
  if (score !== hudCache.score) {
    hudCache.score = score;
    scoreEl.textContent = score.toLocaleString("en-US");
    if (score > 0) {
      scoreEl.classList.remove("bump");
      void scoreEl.offsetWidth;
      scoreEl.classList.add("bump");
    }
  }
  const waveIdx = s[2] | 0;
  const active = s[3] > 0.5;
  const waveText = `Wave ${Math.min(3, waveIdx + 1)} / 3`;
  if (waveText !== hudCache.waveLabel) {
    hudCache.waveLabel = waveText;
    waveLabel.textContent = waveText;
  }
  let stateText = "Incoming";
  if (s[0] === 1) stateText = "Cleared";
  else if (s[0] === 2) stateText = "Dark";
  else if (s[0] === 3) stateText = "Level up";
  else if (active) stateText = waveIdx >= 2 ? "Gloomtide" : "Hold the line";
  if (stateText !== hudCache.waveState) {
    hudCache.waveState = stateText;
    waveState.textContent = stateText;
  }
  const total = Math.max(1, s[8] | 0);
  const remain = active ? clamp(((s[7] | 0) + (s[9] | 0)) / total, 0, 1) : 0;
  const pct = Math.round(remain * 1000) / 10;
  if (pct !== hudCache.threat) {
    hudCache.threat = pct;
    threatFill.style.width = `${pct}%`;
  }
  const combo = s[15] | 0;
  const mult = clamp(1 + combo * 0.15, 1, 4);
  if (combo !== hudCache.combo || mult !== hudCache.mult) {
    hudCache.combo = combo;
    hudCache.mult = mult;
    comboEl.textContent = `×${mult.toFixed(2)}`;
    comboEl.classList.toggle("hot", combo >= 8);
  }
  if (combo > prevCombo && combo >= 2) showCombo(combo);
  if (combo === 0 && prevCombo > 0) calloutUntil = 0;
  prevCombo = combo;

  // Level + XP.
  const level = s[20] | 0;
  const xp = s[18] | 0;
  const xpNext = Math.max(1, s[19] | 0);
  if (level !== hudCache.level) {
    const prev = hudCache.level;
    hudCache.level = level;
    levelNum.textContent = `${level}`;
    if (prev > 0 && level > prev) {
      const badge = levelNum.parentElement;
      badge.classList.remove("pop");
      void badge.offsetWidth;
      badge.classList.add("pop");
    }
  }
  if (xp !== hudCache.xp || xpNext !== hudCache.xpNext) {
    hudCache.xp = xp;
    hudCache.xpNext = xpNext;
    const frac = clamp(xp / xpNext, 0, 1);
    xpFill.style.width = `${Math.round(frac * 1000) / 10}%`;
    xpText.textContent = `${xp} / ${xpNext}`;
  }

  // Active skills (Q / E / F): level, cooldown sweep and remaining time.
  for (let i = 0; i < 3; i++) {
    const lvl = s[45 + i] | 0;
    const cd = s[53 + i];
    const cdMax = s[56 + i];
    const locked = lvl <= 0;
    const cooling = !locked && cd > 0.02;
    const ratio = cdMax > 0 ? clamp(cd / cdMax, 0, 1) : 0;
    skillBtns[i].classList.toggle("locked", locked);
    skillBtns[i].classList.toggle("cooling", cooling);
    skillBtns[i].style.setProperty("--cd", ratio.toFixed(3));
    skillLvs[i].textContent = locked ? "Locked" : `Lv ${lvl}${lvl >= 3 ? " max" : ""}${cooling ? ` · ${cd.toFixed(1)}s` : ""}`;
    skillCds[i].textContent = "";
  }

  const seed = s[24] >>> 0;
  if (seed !== hudCache.seed) {
    hudCache.seed = seed;
    seedEl.textContent = `seed ${pad6(seed)}`;
  }
}

// ---------------------------------------------------------------- frame

function stepFrame(now) {
  if (!ready) return;
  const raw = (now - lastNow) / 1000;
  lastNow = now;
  const dt = clamp(Number.isFinite(raw) ? raw : 0.016, 0, 1 / 30);
  elapsed += dt;

  const pad = readGamepad();

  // Restart keys work any time (new seed), Enter restarts from the finish screen.
  if (pressed.has("KeyR") || pad.restart) {
    startRun(freshSeed(), false);
  } else if (finishVisible && pressed.has("Enter")) {
    startRun(freshSeed(), false);
  }

  // Draft selection takes priority over movement.
  if (draftOpen) {
    let pick = -1;
    if (pressed.has("Digit1") || pressed.has("Numpad1")) pick = 0;
    else if (pressed.has("Digit2") || pressed.has("Numpad2")) pick = 1;
    else if (pressed.has("Digit3") || pressed.has("Numpad3")) pick = 2;
    else if (pad.jumpPressed) pick = 0;
    else if (pad.sk[0]) pick = 1;
    else if (pad.sk[1]) pick = 2;
    if (pick >= 0) pickCard(pick);
  }

  let move = 0, jumpHeld = false, jumpPressed = false;
  let skillBits = 0;
  if (!finishVisible && !draftOpen) {
    const km = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
    move = clamp(km + (touch.right ? 1 : 0) - (touch.left ? 1 : 0) + pad.axis, -1, 1);
    jumpHeld = keys.has("Space") || keys.has("KeyW") || keys.has("ArrowUp") || touch.jump || pad.jumpHeld;
    jumpPressed = pressed.has("Space") || pressed.has("KeyW") || pressed.has("ArrowUp") || touch.jumpPressed || pad.jumpPressed;
    if (pressed.has("KeyQ") || skillEdges[0] || pad.sk[0]) skillBits |= 1;
    if (pressed.has("KeyE") || skillEdges[1] || pad.sk[1]) skillBits |= 2;
    if (pressed.has("KeyF") || skillEdges[2] || pad.sk[2]) skillBits |= 4;
  } else if (draftOpen) {
    // Keep the core awake so its snapshot event list is cleared, but feed no input.
    move = 0; jumpHeld = false; jumpPressed = false; skillBits = 0;
  }
  touch.jumpPressed = false;
  skillEdges[0] = false; skillEdges[1] = false; skillEdges[2] = false;
  pressed.clear();

  tickCore(move, jumpHeld, jumpPressed, skillBits, dt);
  const s = currentSnapshot();
  const mode = s[0] | 0;

  handleEvents(s, now);

  if (mode === 3 && !draftOpen) openDraft(s);
  else if (mode !== 3 && draftOpen) closeDraft();

  // Hoshi pose + scene + particles.
  hoshi.update(dt, {
    elapsed,
    x: s[36], y: s[37], vx: s[38], vy: s[39],
    grounded: s[40] > 0.5,
    facing: s[41] < 0 ? -1 : 1,
    won: mode === 1,
  });
  fx.update(dt, elapsed);
  world.updateAndRender(dt, elapsed, s);
  updateHud(s, now);

  // Timed UI state.
  if (bannerUntil && now >= bannerUntil) {
    bannerUntil = 0;
    banner.classList.remove("show");
  }
  if (calloutUntil && now >= calloutUntil) {
    calloutUntil = 0;
    comboCallout.classList.remove("show");
  }
  if (finishType && !finishVisible && now >= finishAt) showFinish(finishType);
}

let lastNow = performance.now();
let raf = 0;

function frame(now) {
  raf = requestAnimationFrame(frame);
  stepFrame(now);
}

async function boot() {
  try {
    bindTouchButtons();
    if (window.matchMedia("(orientation: portrait)").matches) {
      rotateHint.classList.add("show");
      setTimeout(() => rotateHint.classList.remove("show"), 6500);
    }
    setLoading(0.05, "Summoning the Night…", "Waking the eclipse lantern");
    let progressSum = 0;
    const worldPromise = createWorld(canvas, (p) => {
      progressSum = p;
      setLoading(0.06 + progressSum * 0.74, "Summoning the Night…", "Raising dead groves and Gloomlings");
    });
    const corePromise = loadCore().then((c) => {
      setLoading(0.86, "Summoning the Night…", "Awakening the Blood core");
      return c;
    });
    const [w, c] = await Promise.all([worldPromise, corePromise]);
    world = w;
    core = c.exports;
    handle = c.handle;
    outPtr = c.outPtr;
    memoryRef = core.memory;

    fx = new GloomFx(world.scene);
    fx.setScale(world.pointScale());
    window.addEventListener("resize", () => fx.setScale(world.pointScale()));

    hoshi = createHoshi(world.hoshiRoot);
    world.renderer.compile(world.scene, world.camera);

    setLoading(0.95, "Opening the shrine…", "Almost there");
    startRun(currentSeed, stressMode);
    // Render one priming frame so there is no flash before the loading veil lifts.
    world.updateAndRender(0, 0, currentSnapshot());
    setLoading(1, "Ready", "");
    ready = true;
    loading.classList.add("done");
    lastNow = performance.now();
    raf = requestAnimationFrame(frame);
  } catch (err) {
    failBoot(err);
  }
}

$("again").addEventListener("click", () => startRun(freshSeed(), false));
$("retry").addEventListener("click", () => startRun(currentSeed, false));

// Small debug/QA surface (used by the Playwright checks; harmless in production).
window.__gloomfall = {
  get state() { return f32; },
  get seed() { return currentSeed; },
  get finishVisible() { return finishVisible; },
  get stress() { return stressMode; },
  get world() { return world; },
  get fx() { return fx; },
  get draftOpen() { return draftOpen; },
  get mode() { return f32 ? (f32[0] | 0) : -1; },
  get offers() { return f32 ? [f32[59] | 0, f32[60] | 0, f32[61] | 0] : []; },
  pick: pickCard,
  startRun,
};

boot();
