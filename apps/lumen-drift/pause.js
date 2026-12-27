/**
 * pause.js — unified pause / settings / mobile menu sheet.
 *
 * Opens from the top-bar menu button or Esc during flight. Self-contained:
 * it builds #pause-overlay, owns its focus + open state, persists settings
 * via settings.js and mirrors the live audio mix sliders.
 *
 * Events (all dispatched on window, bubbling CustomEvents):
 *   lumen:pause   detail { open, paused, reason }     — ask app.js to freeze/resume
 *   lumen:action  detail { action }                   — resume | photo | hangar |
 *                                                        controls | map |
 *                                                        replay | restart | quit
 *     Cancelable: call event.preventDefault() when the app handles the action
 *     itself; otherwise pause.js uses a small built-in fallback (click the
 *     matching top-bar button / reload for quit) so the menu still works.
 *   lumen:settings (see settings.js) detail { settings, reducedMotion, reduceFlashes }
 *
 * Public API: window.__lumenPause = { open, close, toggle, isOpen, element, settings }.
 * Orchestrator wiring for freezing simulate(), restart/quit/replay and live
 * quality lives in docs/judging/lumen-drift/integration-ux.md.
 */
import { createSettingsStore, SETTINGS_KEY, DEFAULT_SETTINGS } from "./settings.js";

const PAUSE_ICON = `
<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  <circle cx="32" cy="34" r="27" fill="rgba(255,224,168,.1)"/>
  <path d="M32 7c9 7 14 15 13 25-1 10-7 19-13 26-6-7-12-16-13-26C18 22 23 14 32 7Z" fill="#1b322c" stroke="#e7cc93" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M32 21c4.6 5.4 7.4 9.8 7.4 14.4 0 4.8-3 8.8-7.4 11.4-4.4-2.6-7.4-6.6-7.4-11.4 0-4.6 2.8-9 7.4-14.4Z" fill="#a6ecd4" stroke="#2b2119" stroke-width="1.1"/>
  <path d="M32 28c2.2 2.8 3.5 5 3.5 7.3 0 2.4-1.5 4.4-3.5 5.8-2-1.4-3.5-3.4-3.5-5.8 0-2.3 1.3-4.5 3.5-7.3Z" fill="#fff6dc" opacity=".9"/>
</svg>`;

const SHELL_ICON = (id, size = 18) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false"><use href="#i-${id}"/></svg>`;

function seg(name, label, options, current) {
  return `
    <div class="pause-field">
      <span class="pause-field-label" id="pause-${name}-label">${label}</span>
      <div class="pause-seg" role="group" aria-labelledby="pause-${name}-label" data-seg="${name}">
        ${options.map(([value, text]) =>
          `<button type="button" data-seg-value="${value}" aria-pressed="${value === current ? "true" : "false"}">${text}</button>`
        ).join("")}
      </div>
    </div>`;
}

function audioRow(name, label) {
  return `
    <div class="pause-audio-row">
      <label for="pause-audio-${name}">${label}</label>
      <input id="pause-audio-${name}" type="range" min="0" max="100" step="1" value="100" data-audio-name="${name}">
      <output id="pause-audio-${name}-out" for="pause-audio-${name}">100%</output>
    </div>`;
}

export function createPauseMenu(options = {}) {
  const doc = options.document || (typeof document !== "undefined" ? document : null);
  const win = options.window || (typeof window !== "undefined" ? window : null);
  if (!doc || !doc.body || !win) return null;

  const settings = options.settings || createSettingsStore({ win, doc });

  const overlay = doc.createElement("section");
  overlay.id = "pause-overlay";
  overlay.className = "pause-overlay";
  overlay.setAttribute("aria-hidden", "true");
  overlay.innerHTML = `
    <div class="pause-scrim" data-pause-close></div>
    <div class="pause-sheet" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <header class="pause-head">
        <span class="pause-head-mark" aria-hidden="true">${PAUSE_ICON}</span>
        <div class="pause-head-copy">
          <span class="field-kicker">Lumen Drift · field pause</span>
          <h2 id="pause-title" class="pause-title">Paused</h2>
        </div>
        <span class="pause-balance" aria-hidden="true">Lights gathered <b id="pause-carried">0</b> · Lumen <b id="pause-lumen">0</b></span>
        <button class="icon-btn pause-close" type="button" data-pause-close aria-label="Resume flight">${SHELL_ICON("close")}</button>
      </header>
      <div class="pause-body">
        <nav class="pause-actions" aria-label="Game menu">
          <p class="pause-section-title">Flight</p>
          <button class="pause-btn is-primary" type="button" data-pause-action="resume">
            <span class="pause-btn-icon" aria-hidden="true">▸</span>
            <span class="pause-btn-label">Resume flight</span>
            <kbd>Esc</kbd>
          </button>
          <button class="pause-btn" type="button" data-pause-action="photo">
            <span class="pause-btn-icon" aria-hidden="true">${SHELL_ICON("photo", 17)}</span>
            <span class="pause-btn-label">Photo mode</span>
            <kbd>P</kbd>
          </button>
          <button class="pause-btn" type="button" data-pause-action="hangar">
            <span class="pause-btn-icon" aria-hidden="true">${SHELL_ICON("lumen", 17)}</span>
            <span class="pause-btn-label">Hangar &amp; unlocks</span>
            <kbd>I</kbd>
          </button>
          <button class="pause-btn" type="button" data-pause-action="controls">
            <span class="pause-btn-icon" aria-hidden="true">?</span>
            <span class="pause-btn-label">Controls</span>
            <kbd>?</kbd>
          </button>
          <button class="pause-btn" type="button" data-pause-action="map">
            <span class="pause-btn-icon" aria-hidden="true">${SHELL_ICON("map", 17)}</span>
            <span class="pause-btn-label">Toggle minimap</span>
            <kbd>M</kbd>
          </button>
          <div class="pause-rule" aria-hidden="true"></div>
          <p class="pause-section-title">Journey</p>
          <button class="pause-btn is-quiet" type="button" data-pause-action="replay">
            <span class="pause-btn-label">Replay first flight</span>
          </button>
          <button class="pause-btn is-quiet" type="button" data-pause-action="restart">
            <span class="pause-btn-label">Restart run</span>
          </button>
          <button class="pause-btn is-quiet is-danger" type="button" data-pause-action="quit">
            <span class="pause-btn-label">Quit to title</span>
          </button>
          <p class="pause-status" id="pause-status" role="status" aria-live="polite"></p>
        </nav>
        <div class="pause-settings" aria-label="Settings">
          <p class="pause-section-title">Flight &amp; view</p>
          <div class="pause-field">
            <div class="pause-field-head">
              <label class="pause-field-label" for="pause-sensitivity">Look sensitivity</label>
              <output class="pause-field-value" id="pause-sensitivity-out" for="pause-sensitivity">×1.00</output>
            </div>
            <input id="pause-sensitivity" class="pause-range" type="range" min="0.5" max="2" step="0.05" value="1">
          </div>
          <div class="pause-field">
            <div class="pause-toggle-row">
              <span class="pause-field-label" id="pause-invert-label">Invert look Y</span>
              <button class="pause-toggle" type="button" role="switch" aria-checked="false" aria-labelledby="pause-invert-label" data-toggle="invertY"></button>
            </div>
          </div>
          <div class="pause-field">
            <div class="pause-field-head">
              <label class="pause-field-label" for="pause-shake">Screen shake</label>
              <output class="pause-field-value" id="pause-shake-out" for="pause-shake">100%</output>
            </div>
            <input id="pause-shake" class="pause-range" type="range" min="0" max="100" step="5" value="100">
          </div>
          ${seg("quality", "Render quality", [["auto", "Auto"], ["low", "Low"], ["mid", "Mid"], ["high", "High"]], settings.get().quality)}
          <p class="pause-field-note">Quality applies from the next launch of the valley.</p>

          <p class="pause-section-title">Comfort</p>
          ${seg("reducedMotion", "Reduce motion", [["auto", "Auto"], ["on", "On"], ["off", "Off"]], settings.get().reducedMotion)}
          ${seg("reduceFlashes", "Soften flashes", [["auto", "Auto"], ["on", "On"], ["off", "Off"]], settings.get().reduceFlashes)}

          <p class="pause-section-title">Sound</p>
          ${audioRow("master", "Master")}
          ${audioRow("ambience", "Ambience")}
          ${audioRow("effects", "Effects")}

          <div class="pause-settings-foot">
            <span>Saved on this device.</span>
            <button class="pause-reset" type="button" data-pause-action="reset-settings">Reset settings</button>
          </div>
        </div>
      </div>
    </div>`;
  doc.body.appendChild(overlay);

  const sheet = overlay.querySelector(".pause-sheet");
  const closeButtons = Array.from(overlay.querySelectorAll("[data-pause-close]"));
  const menuBtn = doc.getElementById("menu-btn");
  const statusEl = overlay.querySelector("#pause-status");
  const carriedEl = overlay.querySelector("#pause-carried");
  const lumenEl = overlay.querySelector("#pause-lumen");
  const sensInput = overlay.querySelector("#pause-sensitivity");
  const sensOut = overlay.querySelector("#pause-sensitivity-out");
  const shakeInput = overlay.querySelector("#pause-shake");
  const shakeOut = overlay.querySelector("#pause-shake-out");
  const invertBtn = overlay.querySelector('[data-toggle="invertY"]');
  const resetBtn = overlay.querySelector('[data-pause-action="reset-settings"]');

  let open = false;
  let armTimer = 0;
  const armed = new Map(); // action -> { until, label }

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text || "";
  }

  function syncSettingsUi() {
    const s = settings.get();
    if (sensInput) sensInput.value = String(s.sensitivity);
    if (sensOut) sensOut.textContent = "×" + Number(s.sensitivity).toFixed(2);
    if (shakeInput) shakeInput.value = String(s.shake);
    if (shakeOut) shakeOut.textContent = Math.round(s.shake) + "%";
    if (invertBtn) invertBtn.setAttribute("aria-checked", String(!!s.invertY));
    for (const group of overlay.querySelectorAll(".pause-seg")) {
      const key = group.getAttribute("data-seg");
      for (const btn of group.querySelectorAll("button")) {
        btn.setAttribute("aria-pressed", String(btn.getAttribute("data-seg-value") === s[key]));
      }
    }
  }

  // ---------- Audio mirror: the real gain inputs live in #audio-panel ----------
  const audioNames = ["master", "ambience", "effects"];
  function syncAudioFromOriginals() {
    for (const name of audioNames) {
      const orig = doc.getElementById("audio-" + name);
      const mirror = overlay.querySelector("#pause-audio-" + name);
      const out = overlay.querySelector("#pause-audio-" + name + "-out");
      if (!orig || !mirror) continue;
      const pct = Number(orig.value);
      mirror.value = String(pct);
      if (out) out.textContent = Math.round(pct) + "%";
      const origOut = doc.getElementById("audio-" + name + "-out");
      if (origOut) origOut.textContent = Math.round(pct) + "%";
    }
  }
  for (const name of audioNames) {
    const orig = doc.getElementById("audio-" + name);
    const mirror = overlay.querySelector("#pause-audio-" + name);
    const out = overlay.querySelector("#pause-audio-" + name + "-out");
    if (orig) {
      orig.addEventListener("input", () => {
        if (mirror) mirror.value = orig.value;
        if (out) out.textContent = Math.round(Number(orig.value)) + "%";
      });
    }
    if (mirror && orig) {
      mirror.addEventListener("input", () => {
        const pct = Math.round(Number(mirror.value));
        if (out) out.textContent = pct + "%";
        orig.value = String(pct);
        orig.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
  }
  settings.subscribe(syncSettingsUi);
  syncSettingsUi();
  syncAudioFromOriginals();

  // ---------- Open / close ----------
  function canOpen() {
    const body = doc.body;
    if (!body.classList.contains("playing")) return false;
    if (body.classList.contains("photo")) return false;
    if (doc.getElementById("hangar")?.classList.contains("is-open")) return false;
    if (doc.getElementById("controls-legend")?.classList.contains("is-open")) return false;
    return true;
  }

  function refreshBalance() {
    const score = doc.getElementById("score");
    const lumen = doc.querySelector("#hangar-btn .hangar-count");
    if (carriedEl) carriedEl.textContent = score ? score.textContent : "0";
    if (lumenEl) lumenEl.textContent = lumen ? lumen.textContent : "0";
  }

  function focusPrimary() {
    if (!open || !sheet || sheet.contains(doc.activeElement)) return;
    const first = sheet.querySelector(".pause-btn.is-primary");
    if (first && win.getComputedStyle(first).visibility !== "hidden") first.focus();
  }

  function openMenu() {
    if (open || !canOpen()) return false;
    open = true;
    overlay.classList.add("is-open");
    overlay.setAttribute("aria-hidden", "false");
    doc.body.classList.add("pause-open");
    if (menuBtn) menuBtn.setAttribute("aria-expanded", "true");
    if (doc.exitPointerLock) { try { doc.exitPointerLock(); } catch (err) { /* ignore */ } }
    syncSettingsUi();
    syncAudioFromOriginals();
    refreshBalance();
    setStatus("");
    for (const btn of overlay.querySelectorAll("[data-pause-action]")) {
      const a = btn.getAttribute("data-pause-action");
      if (armed.has(a)) { armed.delete(a); }
    }
    focusPrimary();
    win.setTimeout(focusPrimary, 60);
    win.setTimeout(focusPrimary, 260);
    win.dispatchEvent(new CustomEvent("lumen:pause", { detail: { open: true, paused: true, reason: "open" } }));
    return true;
  }

  function closeMenu(reason = "close", restoreFocus = true) {
    if (!open) return false;
    open = false;
    overlay.classList.remove("is-open");
    overlay.setAttribute("aria-hidden", "true");
    doc.body.classList.remove("pause-open");
    if (menuBtn) menuBtn.setAttribute("aria-expanded", "false");
    win.dispatchEvent(new CustomEvent("lumen:pause", { detail: { open: false, paused: false, reason } }));
    if (restoreFocus) {
      const target = (doc.activeElement && doc.activeElement.closest && doc.activeElement.closest("[data-pause-action],[data-seg-value],[data-toggle]"))
        ? (doc.getElementById("help-btn") || menuBtn)
        : menuBtn;
      // If we opened via Esc from the view, prefer the topbar menu button;
      // the shell's modal manager also restores the last outside focus.
      setTimeout(() => {
        if (open) return;
        const active = doc.activeElement;
        if (menuBtn && (!active || active === doc.body) && menuBtn.offsetParent !== null) menuBtn.focus();
      }, 0);
      if (target && doc.activeElement === doc.body) {
        // no-op: let the modal manager restore focus after it clears inert
      }
    }
    return true;
  }

  function runFallback(action) {
    const click = (id) => {
      const el = doc.getElementById(id);
      if (el) el.click();
    };
    if (action === "photo") click("photo-btn");
    else if (action === "hangar") click("hangar-btn");
    else if (action === "controls") click("help-btn");
    else if (action === "map") click("map-btn");
    else if (action === "quit") win.location.reload();
    else if (action === "restart") win.location.reload();
    else if (action === "replay") {
      try { win.localStorage.removeItem("lumen-drift:onboarding:v1"); } catch (err) { /* ignore */ }
      win.location.reload();
    }
  }

  function runAction(action) {
    if (action === "resume") { closeMenu("resume"); return; }
    if (action === "reset-settings") {
      settings.reset();
      syncSettingsUi();
      setStatus("Settings restored to defaults.");
      resetBtn && resetBtn.focus();
      return;
    }
    // Two-tap confirmation for journey-changing actions.
    if (action === "restart" || action === "quit") {
      const now = Date.now();
      const prev = armed.get(action);
      if (!prev || prev.until < now) {
        const btn = overlay.querySelector(`[data-pause-action="${action}"] .pause-btn-label`);
        if (btn) btn.textContent = action === "restart" ? "Confirm restart?" : "Confirm quit to title?";
        armed.set(action, { until: now + 2800, label: action });
        setStatus(action === "restart" ? "Restarting wipes this run's lights and streak." : "Quitting returns to the title; your save stays.");
        if (armTimer) win.clearTimeout(armTimer);
        armTimer = win.setTimeout(() => {
          armed.delete(action);
          const lbl = overlay.querySelector(`[data-pause-action="${action}"] .pause-btn-label`);
          if (lbl) lbl.textContent = action === "restart" ? "Restart run" : "Quit to title";
          setStatus("");
        }, 2800);
        return;
      }
      if (armTimer) win.clearTimeout(armTimer);
      armed.delete(action);
    }

    const wasOpen = open;
    if (wasOpen) closeMenu("action:" + action, false);
    const ev = new CustomEvent("lumen:action", { detail: { action }, cancelable: true });
    const handled = !win.dispatchEvent(ev);
    if (!handled) runFallback(action);
  }

  overlay.addEventListener("click", (e) => {
    const actionEl = e.target.closest && e.target.closest("[data-pause-action]");
    if (actionEl) {
      e.preventDefault();
      runAction(actionEl.getAttribute("data-pause-action"));
      return;
    }
    const segBtn = e.target.closest && e.target.closest("[data-seg-value]");
    if (segBtn) {
      const group = segBtn.closest(".pause-seg");
      const key = group && group.getAttribute("data-seg");
      const value = segBtn.getAttribute("data-seg-value");
      if (key) {
        if (key === "quality") {
          settings.patch({ quality: value });
          setStatus(value === "auto" ? "Quality: Auto (applies next launch)." : "Quality: " + value[0].toUpperCase() + value.slice(1) + " (applies next launch).");
        } else {
          settings.patch({ [key]: value });
        }
        syncSettingsUi();
      }
      return;
    }
    const toggle = e.target.closest && e.target.closest("[data-toggle]");
    if (toggle) {
      const key = toggle.getAttribute("data-toggle");
      const s = settings.get();
      settings.patch({ [key]: !s[key] });
      syncSettingsUi();
      return;
    }
    if (e.target.closest && e.target.closest("[data-pause-close]")) {
      closeMenu("dismiss");
    }
  });

  sensInput && sensInput.addEventListener("input", () => {
    settings.patch({ sensitivity: Number(sensInput.value) });
    syncSettingsUi();
  });
  shakeInput && shakeInput.addEventListener("input", () => {
    settings.patch({ shake: Number(shakeInput.value) });
    syncSettingsUi();
  });

  if (menuBtn) {
    menuBtn.addEventListener("click", () => {
      if (open) closeMenu("menu");
      else openMenu();
    });
  }

  // ---------- Keyboard ----------
  const BLOCKED_WHILE_PAUSED = new Set(["p", "i", "o", "m", "?", "/"]);
  win.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key ? e.key.toLowerCase() : "";
    const target = e.target;
    const typing = target && ((target.tagName === "INPUT" && target.type !== "range" && target.type !== "checkbox") ||
      target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);

    if (open) {
      if (key === "escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeMenu("escape");
        return;
      }
      if (!typing && BLOCKED_WHILE_PAUSED.has(key)) {
        // Keep game shortcuts from firing underneath the pause sheet.
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      return;
    }

    const body = doc.body;
    if (key === "escape") {
      if (!body.classList.contains("playing")) return;
      if (body.classList.contains("photo")) return;
      if (doc.getElementById("hangar")?.classList.contains("is-open")) return;
      if (doc.getElementById("controls-legend")?.classList.contains("is-open")) return;
      if (doc.getElementById("intro-drawer")?.classList.contains("is-open")) return;
      const audioPanel = doc.getElementById("audio-panel");
      if (audioPanel && audioPanel.classList.contains("is-open")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const audioBtn = doc.getElementById("audio-btn");
        if (audioBtn) audioBtn.click();
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      openMenu();
      return;
    }
    if (key === "escape") return;
  }, true);

  return {
    get isOpen() { return open; },
    get element() { return overlay; },
    settings,
    open: openMenu,
    close: closeMenu,
    toggle: () => (open ? closeMenu("toggle") : openMenu()),
    refresh: () => { syncSettingsUi(); syncAudioFromOriginals(); refreshBalance(); },
  };
}

export function initPauseMenu() {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  if (window.__lumenPause) return window.__lumenPause;
  const settings = createSettingsStore({ win: window, doc: document });
  window.__lumenSettings = settings;
  const pause = createPauseMenu({ settings, window, document });
  window.__lumenPause = pause;
  return pause;
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { initPauseMenu(); }, { once: true });
  } else {
    initPauseMenu();
  }
}

export { SETTINGS_KEY, DEFAULT_SETTINGS };
export default createPauseMenu;
