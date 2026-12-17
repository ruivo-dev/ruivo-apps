/**
 * photo.js — photo mode / postcard export (LD-006).
 *
 * Hides the HUD, freezes the simulation (app.js skips its update step while
 * `active` is true) and exports the live WebGL canvas as a clean PNG with
 * canvas.toBlob + a temporary object URL. Zero backend, no assets.
 *
 * The PNG is pure canvas: the DOM HUD never ends up in it. The canvas is
 * re-rendered synchronously right before toBlob() because the renderer runs
 * with preserveDrawingBuffer off (the buffer is only readable in the same
 * task as the draw).
 *
 * Usage
 * -----
 *   import { createPhotoMode } from "./photo.js";
 *
 *   const photo = createPhotoMode({
 *     canvas,
 *     isStarted: () => started,
 *     render: () => renderer.render(scene, camera),
 *     onToggle: (active) => { ... },   // optional (e.g. fade audio)
 *   });
 *   ...
 *   if (photo.active) { renderer.render(scene, camera); return; } // freeze
 *
 * Keys: P toggles photo mode, Esc exits, Enter saves the PNG while active.
 * Returns { active, setActive, toggle, capture, button }.
 */

function postcardStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return (
    d.getFullYear() +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) + "-" +
    pad(d.getHours()) +
    pad(d.getMinutes()) +
    pad(d.getSeconds())
  );
}

const HINT_TEXT = "Photo mode \u00b7 P exit \u00b7 Enter save";

export function createPhotoMode(deps = {}) {
  const canvas = deps.canvas || null;
  const render = typeof deps.render === "function" ? deps.render : () => {};
  const isStarted = typeof deps.isStarted === "function" ? deps.isStarted : () => true;
  const onToggle = typeof deps.onToggle === "function" ? deps.onToggle : () => {};

  let active = false;
  let savedTimer = 0;

  const hasDom = typeof document !== "undefined" && !!document.body;
  const hasWindow = typeof window !== "undefined";

  // Toggle button lives in the top bar; create it if the page doesn't have it.
  let button = hasDom ? document.getElementById("photo-btn") : null;
  if (!button && hasDom) {
    const host = document.querySelector(".top-actions");
    if (host) {
      button = document.createElement("button");
      button.id = "photo-btn";
      button.className = "icon-btn photo-toggle";
      button.type = "button";
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", "Photo mode (P)");
      button.textContent = "\u25c9";
      host.appendChild(button);
    }
  }

  // Postcard bar: module-owned HUD, only visible while photo mode is on.
  let bar = null;
  let hintEl = null;

  if (hasDom) {
    bar = document.createElement("div");
    bar.id = "photo-bar";
    bar.className = "photo-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Photo mode");

    hintEl = document.createElement("span");
    hintEl.className = "photo-hint";
    hintEl.setAttribute("aria-live", "polite");
    hintEl.textContent = HINT_TEXT;

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "photo-action primary";
    saveBtn.textContent = "Save PNG";
    saveBtn.addEventListener("click", () => capture());

    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.className = "photo-action";
    exitBtn.textContent = "Exit";
    exitBtn.setAttribute("aria-label", "Exit photo mode");
    exitBtn.addEventListener("click", () => setActive(false));

    bar.appendChild(hintEl);
    bar.appendChild(saveBtn);
    bar.appendChild(exitBtn);
    document.body.appendChild(bar);
  }

  function flashSaved() {
    if (!hintEl) return;
    hintEl.textContent = "Postcard saved";
    if (hasWindow) {
      window.clearTimeout(savedTimer);
      savedTimer = window.setTimeout(() => {
        if (hintEl) hintEl.textContent = HINT_TEXT;
      }, 1800);
    }
  }

  function capture() {
    if (!active || !canvas) return;
    // Re-render in this task so the drawing buffer is still readable by toBlob.
    try {
      render();
    } catch (err) {
      // Keep trying: an empty capture is still better than a crash.
    }
    if (typeof canvas.toBlob !== "function") return;
    try {
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "lumen-drift-" + postcardStamp() + ".png";
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (hasWindow) window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        flashSaved();
      }, "image/png");
    } catch (err) {
      // Export is best-effort (some embedded browsers block downloads).
    }
  }

  function setActive(v) {
    const next = !!v && hasDom;
    if (next === active) return;
    active = next;
    if (hasDom) document.body.classList.toggle("photo", active);
    if (button) {
      button.setAttribute("aria-pressed", String(active));
      button.setAttribute("aria-label", active ? "Exit photo mode (P)" : "Photo mode (P)");
      button.classList.toggle("is-on", active);
    }
    onToggle(active);
  }

  function onKeyDown(e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key ? e.key.toLowerCase() : "";
    if (k === "p") {
      if (e.repeat || !isStarted()) return;
      e.preventDefault();
      setActive(!active);
      return;
    }
    if (!active) return;
    if (k === "escape") {
      e.preventDefault();
      setActive(false);
    } else if (k === "enter") {
      if (e.repeat) return;
      e.preventDefault();
      capture();
    }
  }

  if (hasWindow) window.addEventListener("keydown", onKeyDown);
  if (button) {
    button.addEventListener("click", () => {
      if (isStarted()) setActive(!active);
    });
  }

  return {
    get active() {
      return active;
    },
    setActive,
    toggle: () => setActive(!active),
    capture,
    button,
  };
}

export default createPhotoMode;
