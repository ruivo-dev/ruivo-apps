import * as THREE from "three";
import { createWorld, OUT_FLOATS, ENEMY_OFF, ENEMY_STRIDE, EVENT_OFF, EVENT_STRIDE } from "./world.js";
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
const bloomWrap = $("bloom-wrap");
const bloomFill = $("bloom-fill");
const bloomHint = $("bloom-hint");
const banner = $("banner");
const bannerTitle = $("banner-title");
const bannerSub = $("banner-sub");
const comboCallout = $("combo-callout");
const touchEl = $("touch");
const rotateHint = $("rotate-hint");
const coarsePointer = window.matchMedia("(hover: none), (pointer: coarse)").matches;

const EV_STOMP = 1, EV_JUMP = 2, EV_JUMP2 = 3, EV_LAND = 4, EV_SPRING = 5, EV_BURST = 6, EV_LANTERN = 7;
const EV_WAVE_START = 8, EV_WAVE_CLEAR = 9, EV_WIN = 10, EV_LOSE = 11, EV_RESPAWN = 12, EV_SPLIT = 13;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad6 = (n) => String(n).padStart(6, "0");
const fmtTime = (sec) => {
  const t = Math.max(0, Math.floor(sec));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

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
const touch = { left: false, right: false, jump: false, jumpPressed: false, burstPressed: false };
let padPrev = { jump: false, burst: false, restart: false };
let hintHidden = false;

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
  padPrev = { jump: false, burst: false, restart: false };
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
      else if (act === "burst") touch.burstPressed = true;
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
}

function readGamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let pad = null;
  for (const p of pads) { if (p && p.connected) { pad = p; break; } }
  if (!pad) {
    padPrev = { jump: false, burst: false, restart: false };
    return { axis: 0, jumpHeld: false, jumpPressed: false, burstPressed: false, restart: false };
  }
  const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
  const jumpHeld = b(0) || b(12);
  const burstHeld = b(2) || b(3);
  const restartHeld = b(9) || b(8);
  const rawAxis = pad.axes[0] || 0;
  const dpad = (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
  const axis = Math.abs(rawAxis) > 0.22 ? rawAxis : dpad;
  const out = {
    axis: clamp(axis, -1, 1),
    jumpHeld,
    jumpPressed: jumpHeld && !padPrev.jump,
    burstPressed: burstHeld && !padPrev.burst,
    restart: restartHeld && !padPrev.restart,
  };
  padPrev = { jump: jumpHeld, burst: burstHeld, restart: restartHeld };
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
  hp: -1, score: -1, wave: -1, waveActive: null, combo: -1, mult: -1, bloom: -1,
  waveLabel: "", waveState: "", seed: -1, threat: -1, bloomReady: null,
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
  loadingTitle.textContent = "The sky is out of reach";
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

function tickCore(move, jumpHeld, jumpPressed, burstPressed, dt) {
  core.gf_tick(handle, move, jumpHeld ? 1 : 0, jumpPressed ? 1 : 0, burstPressed ? 1 : 0, dt, outPtr, OUT_FLOATS);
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
  clearEl.classList.remove("show", "lose");
  hud.classList.remove("dim");
  comboCallout.classList.remove("show");
  banner.classList.remove("show");
  pipsBuilt = -1;
  prevHp = -1;
  prevCombo = -1;
  hudCache.hp = -1; hudCache.score = -1; hudCache.wave = -1; hudCache.waveActive = null;
  hudCache.combo = -1; hudCache.mult = -1; hudCache.bloom = -1; hudCache.waveLabel = ""; hudCache.waveState = "";
  hudCache.seed = -1; hudCache.threat = -1; hudCache.bloomReady = null;
}

function startRun(seed, stress = false) {
  currentSeed = (seed >>> 0) || 1;
  stressMode = stress;
  keys.clear();
  pressed.clear();
  touch.left = false; touch.right = false; touch.jump = false; touch.jumpPressed = false; touch.burstPressed = false;
  padPrev = { jump: false, burst: false, restart: false };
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
    formatBanner("Defend the Lantern", "Gloomlings are coming", 1900);
  }
}

function showFinish(kind) {
  const s = currentSnapshot();
  finishVisible = true;
  finishType = kind;
  clearEl.classList.toggle("lose", kind === "lose");
  clearTitle.textContent = kind === "win" ? "Gloomfall Cleared!" : "The Lantern Faded";
  clearSub.textContent = kind === "win"
    ? "The Star Lantern is still shining. Hoshi holds the shrine."
    : "The Gloomlings snuffed the Star Lantern — but the night can be retried.";
  $("final-score").textContent = Math.round(s[14]).toLocaleString("en-US");
  $("final-kills").textContent = Math.round(s[19]).toLocaleString("en-US");
  $("final-combo").textContent = `×${Math.max(1, s[17] | 0)}`;
  $("final-peak").textContent = `${s[10] | 0}`;
  const hp = s[11] | 0;
  const hpMax = s[12] | 0;
  const extra = kind === "win" ? ` · Lantern ${hp}/${hpMax}` : "";
  $("final-meta").textContent = `Seed ${pad6(currentSeed)} · ${fmtTime(s[1])} · Wave ${Math.min(3, (s[2] | 0) + 1)}${extra}`;
  clearEl.classList.add("show");
  hud.classList.add("dim");
  comboCallout.classList.remove("show");
}

function showBannerForWave(wave) {
  if (wave === 1) formatBanner("Wave 1", "Gloomlings incoming", 1700);
  else if (wave === 2) formatBanner("Wave 2", "The swarm thickens", 1700);
  else formatBanner("Wave 3", "Gloomtide", 1900);
}

function handleEvents(s, now) {
  const count = Math.min(96, s[44] | 0);
  for (let i = 0; i < count; i++) {
    const b = EVENT_OFF + i * EVENT_STRIDE;
    const typ = s[b] | 0;
    const a = s[b + 1], bb = s[b + 2], c = s[b + 3], d = s[b + 4], e = s[b + 5];
    if (typ === EV_STOMP) {
      fx.stompHit(a, bb, d, e);
      world.addShake(Math.min(0.34, 0.12 + d * 0.012));
      playSfx("stomp", 0.62, 1 + Math.min(0.7, (s[15] | 0) * 0.03));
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
    } else if (typ === EV_BURST) {
      fx.burstWave(a, bb, c);
      playSfx("burst", 0.85);
      world.addShake(0.48);
      hoshi.impulse(-3.8);
      formatBanner("Hanami Burst!", `${Math.round(d)} banished`, 1200);
    } else if (typ === EV_LANTERN) {
      world.noteLanternHit();
      fx.lanternHit(0, 0);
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
      fx.rings.spawn(0, 1.2, 0.6, 5.2, 0.9, 0xffe08a, 0.65, 0.12);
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
    }
  }
}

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
  const mult = s[46];
  const comboKey = combo * 10 + Math.round(mult * 100);
  if (comboKey !== hudCache.combo * 10 + hudCache.mult) {
    hudCache.combo = combo;
    hudCache.mult = mult;
    comboEl.textContent = `×${mult.toFixed(2)}`;
    comboEl.classList.toggle("hot", combo >= 8);
  }
  if (combo > prevCombo && combo >= 2) showCombo(combo);
  if (combo === 0 && prevCombo > 0) calloutUntil = 0;
  prevCombo = combo;
  const bloom = clamp(s[18], 0, 1);
  const bloomPct = Math.round(bloom * 1000) / 10;
  if (bloomPct !== hudCache.bloom) {
    hudCache.bloom = bloomPct;
    bloomFill.style.width = `${bloomPct}%`;
  }
  const ready = s[42] > 0.5;
  if (ready !== hudCache.bloomReady) {
    hudCache.bloomReady = ready;
    bloomWrap.classList.toggle("ready", ready);
    bloomHint.textContent = coarsePointer ? (ready ? "Burst!" : "Burst") : (ready ? "E · Burst!" : "E");
  }
  const seed = s[22] >>> 0;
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

  let move = 0, jumpHeld = false, jumpPressed = false, burstPressed = false;
  if (!finishVisible) {
    const km = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
    move = clamp(km + (touch.right ? 1 : 0) - (touch.left ? 1 : 0) + pad.axis, -1, 1);
    jumpHeld = keys.has("Space") || keys.has("KeyW") || keys.has("ArrowUp") || touch.jump || pad.jumpHeld;
    jumpPressed = pressed.has("Space") || pressed.has("KeyW") || pressed.has("ArrowUp") || touch.jumpPressed || pad.jumpPressed;
    burstPressed = pressed.has("KeyE") || pressed.has("ShiftLeft") || touch.burstPressed || pad.burstPressed;
  }
  touch.jumpPressed = false;
  touch.burstPressed = false;
  pressed.clear();

  tickCore(move, jumpHeld, jumpPressed, burstPressed, dt);
  const s = currentSnapshot();
  const mode = s[0] | 0;

  handleEvents(s, now);

  // Hoshi pose + scene + particles.
  hoshi.update(dt, {
    elapsed,
    x: s[34], y: s[35], vx: s[36], vy: s[37],
    grounded: s[38] > 0.5,
    facing: s[39] < 0 ? -1 : 1,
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
    if (coarsePointer) {
      bloomHint.textContent = "Burst";
      if (window.matchMedia("(orientation: portrait)").matches) {
        rotateHint.classList.add("show");
        setTimeout(() => rotateHint.classList.remove("show"), 6500);
      }
    }
    setLoading(0.05, "Summoning the Gloom…", "Waking the Star Lantern");
    let progressSum = 0;
    const worldPromise = createWorld(canvas, (p) => {
      progressSum = p;
      setLoading(0.06 + progressSum * 0.74, "Summoning the Gloom…", "Painting islands and Gloomlings");
    });
    const corePromise = loadCore().then((c) => {
      setLoading(0.86, "Summoning the Gloom…", "Awakening the Blood core");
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
  startRun,
};

boot();
