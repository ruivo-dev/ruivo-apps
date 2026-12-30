/**
 * main.js - boot, input and the frame loop.
 *
 * Everything the player touches turns into a call on the game; the game
 * turns state into view/HUD/audio. This file also owns the browser edges:
 * audio unlock, keyboard and pointer, visibility pause, settings.
 */

import { createView } from "./view.js";
import { createUI } from "./ui.js";
import { createAudio } from "./audio.js";
import { createGame, loadBloodEngine } from "./game.js";
import { loadSave, persist, selectWorld } from "./meta.js";
import { VERSION, CHANGELOG } from "./version.js";
import { cycleSkin, skinById } from "./unlocks.js";

async function boot() {
  const canvas = document.getElementById("scene");
  const save = loadSave();
  const ui = createUI();
  const audio = createAudio();
  const view = createView(canvas, { bloom: save.settings.bloom });
  ui.setHudSink({
    hud: (s) => view.setHUD(s),
    popup: (text, x, y, cls) => view.popup(text, x, y, cls),
    visible: (on) => view.setHudVisible(on),
  });
  const engine = await loadBloodEngine(`game.wasm?v=${encodeURIComponent(VERSION)}`);
  const game = createGame({ view, ui, audio, save, onSave: () => persist(save), engine });

  function unlock() {
    // The audio module is idempotent: it resumes a suspended context, which
    // matters on iOS where the first gesture may not be enough.
    audio.unlock();
  }

  function applySettings() {
    document.body.classList.toggle("reduce-motion", save.settings.reduceMotion);
    view.setBloom(save.settings.bloom);
    view.setPixel(save.settings.pixel !== false);
    view.setReducedMotion(save.settings.reduceMotion);
    view.setShakeScale(save.settings.shake !== false);
    view.setTrajectory(Boolean(save.settings.trajectory));
    view.setSkin(skinById(save.skins.selected).color);
    audio.setMuted(save.settings.muted);
    audio.setVolumes({ sfx: save.settings.sfxVolume ?? 0.8, music: save.settings.musicVolume ?? 0.7 });
    ui.setMuted(save.settings.muted);
  }

  function toggleMute() {
    save.settings.muted = !save.settings.muted;
    persist(save);
    applySettings();
  }

  ui.bind({
    onPlay: () => { unlock(); game.startRun(); },
    onDaily: () => { unlock(); game.startDaily(); },
    onWorld: () => {
      unlock();
      ui.showWorlds(save, {
        onPick: (world) => { selectWorld(save, world); persist(save); audio.reel(); ui.showTitle(save); },
        onBack: () => ui.showTitle(save),
      });
    },
    onMeta: () => { unlock(); game.showMeta(); },
    onMetaBack: () => game.backFromMeta(),
    onHowBack: () => ui.showTitle(save),
    onLog: () => ui.showLog(VERSION, CHANGELOG, () => ui.showTitle(save)),
    onLogPause: () => ui.showLog(VERSION, CHANGELOG, () => ui.showPause(save.settings)),
    onRetry: () => { unlock(); game.startRun(); },
    onHome: () => game.showTitle(),
    onResume: () => game.togglePause(),
    onQuit: () => game.abandon(),
    onPause: () => game.togglePause(),
    onMute: toggleMute,
    onSkin: () => {
      const skin = cycleSkin(save);
      persist(save);
      view.setSkin(skin.color);
      ui.showTitle(save);
    },
    onNudge: () => game.nudge(),
    onMab: () => game.mab(),
    onWager: () => game.toggleWager(),
    onSetting: (key, value) => {
      save.settings[key] = value;
      persist(save);
      applySettings();
    },
    onOpenSettings: () => ui.showSettings(save.settings, { onBack: () => ui.showTitle(save) }),
    onOpenPauseSettings: () => ui.showSettings(save.settings, { onBack: () => ui.showPause(save.settings) }),
    onTestSfx: () => { unlock(); audio.coin(); },
  });

  applySettings();

  // ------------------------------------------------------------ input

  canvas.addEventListener("pointermove", (event) => {
    if (ui.isScreenOpen()) return;
    if (game.state.mode === "aim" || game.state.mode === "drop") game.aim(view.aimFromScreen(event.clientX));
  });
  canvas.addEventListener("pointerdown", (event) => {
    unlock();
    if (ui.isScreenOpen() || game.state.mode !== "aim") return;
    game.aim(view.aimFromScreen(event.clientX));
    try { canvas.setPointerCapture(event.pointerId); } catch { /* not all pointers capture */ }
  });
  canvas.addEventListener("pointerup", () => {
    if (!ui.isScreenOpen() && game.state.mode === "aim") game.drop();
  });

  window.addEventListener("keydown", (event) => {
    unlock();
    const mode = game.state.mode;
    const key = event.key;
    const inScreen = ui.isScreenOpen();
    if (inScreen && key !== "Escape") return;
    if (key === " " || key === "Spacebar") {
      if (mode === "aim") { game.drop(); event.preventDefault(); }
      return;
    }
    if (key === "ArrowLeft" || key === "a" || key === "A") {
      if (mode === "aim" || mode === "drop") { game.aimBy(-0.36); event.preventDefault(); }
      return;
    }
    if (key === "ArrowRight" || key === "d" || key === "D") {
      if (mode === "aim" || mode === "drop") { game.aimBy(0.36); event.preventDefault(); }
      return;
    }
    if (key === "n" || key === "N") { game.nudge(); return; }
    if (key === "b" || key === "B") { game.mab(); return; }
    if (key === "m" || key === "M") { toggleMute(); return; }
    if (key === "Escape") {
      if (inScreen && !["pause", "meta"].includes(mode)) return;
      if (mode === "meta") { game.backFromMeta(); return; }
      if (["aim", "drop", "clear", "pause"].includes(mode)) game.togglePause();
      return;
    }
    if (key === "r" || key === "R") {
      if (mode === "over") game.startRun();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && ["aim", "drop", "clear"].includes(game.state.mode)) game.togglePause();
  });

  // ------------------------------------------------------------ gamepad
  // Steam Deck friendly: left stick / d-pad aims, A drops, X nudges,
  // Start pauses. Steam Input can still map everything to keyboard/mouse.

  const padHeld = { a: false, x: false, start: false };

  function pollPad() {
    if (ui.isScreenOpen()) return;
    const pad = navigator.getGamepads?.().find(Boolean);
    if (!pad) return;
    const mode = game.state.mode;
    const axis = pad.axes[0] ?? 0;
    const left = pad.buttons[14]?.pressed || axis < -0.35;
    const right = pad.buttons[15]?.pressed || axis > 0.35;
    if (mode === "aim" || mode === "drop") {
      if (left) game.aimBy(-0.2);
      if (right) game.aimBy(0.2);
    }
    const a = Boolean(pad.buttons[0]?.pressed);
    if (a && !padHeld.a) {
      unlock();
      if (mode === "aim") game.drop();
      else if (mode === "over") game.startRun();
    }
    padHeld.a = a;
    const x = Boolean(pad.buttons[2]?.pressed);
    if (x && !padHeld.x) game.nudge();
    padHeld.x = x;
    const start = Boolean(pad.buttons[9]?.pressed);
    if (start && !padHeld.start) {
      if (mode === "meta") game.backFromMeta();
      else if (["aim", "drop", "clear", "pause"].includes(mode)) game.togglePause();
    }
    padHeld.start = start;
  }

  // ------------------------------------------------------------ debug routes

  const params = new URLSearchParams(location.search);
  if (params.has("stage")) {
    game.startRun();
    game.debugJump(Math.max(1, Number(params.get("stage")) || 1), params.get("anomaly") || undefined);
  } else {
    game.showTitle();
  }

  // ------------------------------------------------------------ loop

  let last = performance.now();
  function frame(now) {
    // The first rAF timestamp can predate the boot-time performance.now()
    // (long boot under heavy load), so never let dt go negative.
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    pollPad();
    game.update(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Expose a tiny handle for QA and the console; harmless in production.
  window.cometfall = { game, view, save, ui, audio };

  // Offline shell + installable app (Steam Deck, phones). Network-first, so
  // the dev server still wins while it is reachable.
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

boot().catch((error) => {
  console.error(error);
  const fatal = document.getElementById("fatal");
  if (fatal) {
    fatal.hidden = false;
    document.getElementById("fatal-detail").textContent = String(error?.message ?? error);
  }
});
