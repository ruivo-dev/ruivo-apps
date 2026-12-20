// Gloamvault entry point: wires Phaser, the DOM UI and the event bus.

import { bus } from "./bus.js";
import { audio } from "./audio.js";
import { UI } from "./ui.js";
import { VIEW } from "./config.js";
import { BootScene } from "./scenes/BootScene.js";
import { GameScene } from "./scenes/GameScene.js";

new UI();

// Phones in portrait get the whole screen (the vault fills the view and the
// camera follows); everything else keeps the classic 16:9 fit.
const coarsePointer = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
const portraitPhone = coarsePointer && window.innerHeight > window.innerWidth;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: VIEW.width,
  height: VIEW.height,
  backgroundColor: "#070b12",
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: portraitPhone ? Phaser.Scale.ENVELOP : Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: "arcade",
    arcade: { gravity: { x: 0, y: 0 }, debug: false },
  },
  scene: [BootScene, GameScene],
});

let lastClass = "warden";

bus.on("ui:class", ({ id, seed, daily }) => {
  lastClass = id;
  audio.init();
  game.scene.start("Game", { classId: id, seed, daily });
});

bus.on("ui:retry", ({ classId, seed, daily } = {}) => {
  game.scene.stop("Game");
  game.scene.start("Game", { classId: classId ?? lastClass, seed, daily });
});

bus.on("ui:menu", () => {
  game.scene.stop("Game");
});

bus.on("ui:pause-request", () => {
  const scene = game.scene.getScene("Game");
  if (scene && scene.scene.isActive()) scene.togglePause();
});

// Small handle for smoke tests and debugging from the console.
window.__gloam = { game, bus };

// Never fail to a silent black screen: surface the error and offer recovery.
function showFatal(err) {
  console.error("[gloamvault] fatal:", err);
  document.getElementById("fade")?.classList.remove("is-on");
  const panel = document.getElementById("fatal");
  if (!panel) return;
  panel.classList.remove("is-hidden");
  const msg = document.getElementById("fatal-msg");
  if (msg) msg.textContent = String(err?.message ?? err ?? "Unknown error").slice(0, 240);
}
window.addEventListener("error", (e) => showFatal(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => showFatal(e.reason));

document.getElementById("fatal-reload")?.addEventListener("click", () => location.reload());
document.getElementById("fatal-reset")?.addEventListener("click", async () => {
  try {
    localStorage.clear();
    const regs = await navigator.serviceWorker?.getRegistrations?.();
    await Promise.all((regs ?? []).map((r) => r.unregister()));
    const keys = await caches?.keys?.();
    await Promise.all((keys ?? []).map((k) => caches.delete(k)));
  } catch {
    /* best effort */
  }
  location.reload();
});

// PWA: after the first load the service worker keeps the shell around, so a
// repeat visit still boots offline. Registration is best-effort.
if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
