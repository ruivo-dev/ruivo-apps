/**
 * shell.js — title ledger, boot veil, keyboard conveniences and the modal
 * focus contract for the whole shell. Loaded before app.js; depends on no
 * other module.
 *
 * What it does
 * ------------
 *  - Title slide-over drawers (Daily pilots / About) with focus trap + Esc.
 *  - Click-anywhere / press-any-key to begin flight on the title.
 *  - Loading veil: hides #loading-veil once the page has loaded (or when
 *    app.js calls window.__lumenShell.hideVeil() after shader warm-up).
 *  - Modal focus contract for #hangar, #controls-legend and #pause-overlay:
 *    sets `inert` on the rest of the page, traps Tab inside the open dialog,
 *    and restores focus to the opener on close (idempotent with the modules
 *    that already focus their own close buttons).
 *  - Robust `O` audio-mix shortcut during flight (controls.js/app.js only
 *    cover pre-start), and live aria-label mirrors for the currency chips.
 *  - Blurs focused top-bar controls when photo mode opens so no title /
 *    tooltip ghost lingers over the viewfinder.
 */
(() => {
  "use strict";
  const doc = document;
  const win = window;
  const body = doc.body;
  const $ = (sel, root = doc) => root.querySelector(sel);

  // ---------- Loading veil ----------
  const veil = doc.getElementById("loading-veil");
  let veilHidden = false;
  function hideVeil() {
    if (veilHidden) return;
    veilHidden = true;
    doc.documentElement.classList.remove("is-loading");
    body.classList.remove("is-loading");
    if (veil) veil.setAttribute("aria-hidden", "true");
  }
  function showVeil() {
    veilHidden = false;
    doc.documentElement.classList.add("is-loading");
    body.classList.add("is-loading");
  }
  function scheduleVeilHide() {
    // Two frames let the first painted title (or the booted canvas) land
    // before the veil fades. app.js may call hideVeil() earlier/later.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      win.setTimeout(hideVeil, 420);
    }));
  }
  if (doc.readyState === "complete") scheduleVeilHide();
  else win.addEventListener("load", scheduleVeilHide, { once: true });
  // Safety net: never leave a player behind the veil if `load` is delayed.
  win.setTimeout(hideVeil, 4500);

  // ---------- Title ledger drawers ----------
  const intro = doc.getElementById("intro");
  const introPanel = $(".title-panel", intro || doc);
  const drawer = doc.getElementById("intro-drawer");
  const drawerTabs = drawer ? Array.from(drawer.querySelectorAll("[data-drawer-tab]")) : [];
  const drawerPanels = drawer ? Array.from(drawer.querySelectorAll("[data-drawer-view]")) : [];
  const drawerTriggers = intro ? Array.from(intro.querySelectorAll("[data-intro-drawer]")) : [];
  let drawerOpen = false;
  let drawerView = "daily";
  let drawerOpener = null;

  function setDrawerView(view) {
    const next = view === "about" ? "about" : "daily";
    drawerView = next;
    for (const tab of drawerTabs) {
      tab.setAttribute("aria-selected", String(tab.getAttribute("data-drawer-tab") === next));
    }
    for (const panel of drawerPanels) {
      const match = panel.getAttribute("data-drawer-view") === next;
      panel.hidden = !match;
    }
    for (const trigger of drawerTriggers) {
      trigger.setAttribute("aria-expanded", String(drawerOpen && trigger.getAttribute("data-intro-drawer") === next));
    }
  }

  function focusablesIn(root) {
    if (!root) return [];
    const sel = 'a[href],button:not([disabled]),summary,input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    return Array.from(root.querySelectorAll(sel)).filter((el) => {
      if (el.hidden) return false;
      if (el.closest("[hidden]")) return false;
      const cs = win.getComputedStyle(el);
      return cs.visibility !== "hidden" && cs.display !== "none" && el.getClientRects().length > 0;
    });
  }

  function openDrawer(view, opener) {
    if (!drawer || !intro || intro.classList.contains("is-hidden")) return;
    drawerOpener = opener || doc.activeElement;
    drawerOpen = true;
    setDrawerView(view || "daily");
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    if (introPanel) {
      introPanel.setAttribute("inert", "");
      introPanel.setAttribute("aria-hidden", "true");
    }
    focusDrawer();
    // The drawer fades/slides in (visibility transitions), so retry once it is focusable.
    win.setTimeout(focusDrawer, 60);
    win.setTimeout(focusDrawer, 320);
  }

  function focusDrawer() {
    if (!drawerOpen || !drawer) return;
    if (drawer.contains(doc.activeElement)) return;
    const active = drawer.querySelector('[data-drawer-tab][aria-selected="true"]');
    (active || drawer.querySelector("[data-drawer-close]"))?.focus();
  }

  function closeDrawer(restore = true) {
    if (!drawer || !drawerOpen) return;
    drawerOpen = false;
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    if (introPanel) {
      introPanel.removeAttribute("inert");
      introPanel.removeAttribute("aria-hidden");
    }
    for (const trigger of drawerTriggers) trigger.setAttribute("aria-expanded", "false");
    if (restore) {
      const target = drawerOpener && doc.contains(drawerOpener) ? drawerOpener : drawerTriggers[0];
      if (target && typeof target.focus === "function") target.focus();
    }
    drawerOpener = null;
  }

  for (const trigger of drawerTriggers) {
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const view = trigger.getAttribute("data-intro-drawer");
      if (drawerOpen && drawerView === view) closeDrawer();
      else openDrawer(view, trigger);
    });
  }
  if (drawer) {
    drawer.addEventListener("click", (e) => {
      const tab = e.target.closest && e.target.closest("[data-drawer-tab]");
      if (tab) {
        setDrawerView(tab.getAttribute("data-drawer-tab"));
        tab.focus();
        return;
      }
      if (e.target.closest && e.target.closest("[data-drawer-close]")) {
        closeDrawer();
      }
    });
  }

  // ---------- Start from the title: click anywhere / press any key ----------
  function startFromTitle() {
    if (body.classList.contains("playing")) return;
    if (drawerOpen) return;
    if (intro && intro.classList.contains("is-hidden")) return;
    const btn = doc.getElementById("start-btn");
    if (btn) btn.click();
  }

  if (intro) {
    intro.addEventListener("click", (e) => {
      if (body.classList.contains("playing") || drawerOpen) return;
      if (e.target.closest && e.target.closest("button,a,input,label,select,textarea,#intro-drawer")) return;
      startFromTitle();
    });
  }

  win.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (drawerOpen) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeDrawer();
        return;
      }
      if (e.key === "Tab") {
        const items = focusablesIn(drawer);
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        const active = doc.activeElement;
        if (!drawer.contains(active)) {
          e.preventDefault();
          first.focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
      return;
    }
    if (body.classList.contains("playing")) return;
    if (intro && intro.classList.contains("is-hidden")) return;
    const t = e.target;
    const typing = t && ((t.tagName === "INPUT" && t.type !== "range") || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    if (typing) return;
    if (e.repeat) return;
    const key = e.key || "";
    if (key === "Escape" || key === "Tab" || key === "Shift" || key === "Alt" || key === "Control" || key === "Meta" || key === "CapsLock") return;
    // Game shortcuts keep their existing meaning on the title (O audio mix).
    if (/^[oimp?]$/i.test(key)) return;
    startFromTitle();
  });

  // ---------- Modal focus contract: hangar, legend, pause ----------
  const MODAL_IDS = ["hangar", "controls-legend", "pause-overlay"];
  const modalEls = () => MODAL_IDS.map((id) => doc.getElementById(id)).filter(Boolean);
  const isOpenModal = (el) => !!el && el.classList.contains("is-open");
  let activeModal = null;
  let lastOutsideFocus = null;

  const focusObserverOpts = { capture: true, passive: true };
  doc.addEventListener("focusin", (e) => {
    const t = e.target;
    if (!t || t === doc.body) return;
    const inside = modalEls().some((el) => el.contains(t));
    if (!inside && !(drawer && drawer.contains(t))) lastOutsideFocus = t;
  }, focusObserverOpts);

  const SKIP_INERT = new Set(["SCRIPT", "STYLE", "LINK", "TEMPLATE"]);
  function setBackgroundInert(except) {
    for (const child of Array.from(body.children)) {
      if (child === except) continue;
      if (SKIP_INERT.has(child.tagName)) continue;
      if (child.classList.contains("icon-sprite") || child.classList.contains("loading-veil")) continue;
      if (except) {
        if (!child.hasAttribute("inert")) child.setAttribute("inert", "");
      } else {
        if (child.hasAttribute("inert")) child.removeAttribute("inert");
      }
    }
  }

  function focusFirstIn(el) {
    const items = focusablesIn(el);
    if (items.length) items[0].focus();
    else if (el.setAttribute) {
      el.setAttribute("tabindex", "-1");
      el.focus();
    }
  }

  function focusModal(el) {
    if (activeModal !== el || el.contains(doc.activeElement)) return;
    const preferred = el.querySelector(".pause-btn.is-primary, [data-legend-close], .hangar-close");
    if (preferred && preferred.getClientRects().length && win.getComputedStyle(preferred).visibility !== "hidden") preferred.focus();
    else {
      const items = focusablesIn(el);
      if (items.length) items[0].focus();
    }
  }

  function openModal(el) {
    activeModal = el;
    setBackgroundInert(el);
    // Dialogs transition visibility in; focus can only land once visible, so
    // try now and again after the opening transition. Never steal focus if
    // the player already tabbed inside.
    focusModal(el);
    win.setTimeout(() => focusModal(el), 60);
    win.setTimeout(() => focusModal(el), 280);
  }

  function closeModal(el) {
    setBackgroundInert(null);
    activeModal = null;
    const active = doc.activeElement;
    const inside = !active || active === doc.body || el.contains(active);
    if (!inside) return;
    let target = lastOutsideFocus;
    if (!target || !doc.contains(target)) {
      target = doc.getElementById("menu-btn") || doc.getElementById("hangar-btn") || doc.getElementById("help-btn");
    }
    if (target && typeof target.focus === "function" && target.getClientRects().length) {
      try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
    }
  }

  let syncQueued = false;
  function syncModals() {
    syncQueued = false;
    const openEl = modalEls().find(isOpenModal) || null;
    if (openEl === activeModal) return;
    if (activeModal) closeModal(activeModal);
    if (openEl) openModal(openEl);
  }
  function queueSync() {
    if (syncQueued) return;
    syncQueued = true;
    Promise.resolve().then(syncModals);
  }

  const bodyObserver = new MutationObserver(queueSync);
  bodyObserver.observe(body, {
    attributes: true,
    attributeFilter: ["class"],
    childList: true,
    subtree: true,
  });
  // A modal may already be open when this module boots.
  syncModals();

  win.addEventListener("keydown", (e) => {
    if (!activeModal || e.key !== "Tab") return;
    if (drawerOpen) return;
    const items = focusablesIn(activeModal);
    if (!items.length) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = doc.activeElement;
    if (!activeModal.contains(active)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }, true);

  // ---------- Audio mix shortcut O during flight + close button ----------
  const legendDone = doc.querySelector(".legend-done");
  if (legendDone) {
    legendDone.addEventListener("click", () => {
      const closeBtn = doc.querySelector("#controls-legend .legend-close");
      if (closeBtn) closeBtn.click();
    });
  }
  const audioBtn = doc.getElementById("audio-btn");
  const audioPanel = doc.getElementById("audio-panel");
  const audioClose = doc.querySelector("[data-audio-close]");
  if (audioClose && audioBtn) {
    audioClose.addEventListener("click", () => {
      if (audioPanel && audioPanel.classList.contains("is-open")) audioBtn.click();
    });
  }
  win.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key ? e.key.toLowerCase() : "";
    if (key !== "o") return;
    if (!body.classList.contains("playing")) return; // title is handled by app.js
    if (body.classList.contains("photo")) return;
    if (activeModal) return;
    const t = e.target;
    if (t && ((t.tagName === "INPUT" && t.type !== "range") || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    if (!audioBtn) return;
    e.preventDefault();
    audioBtn.click();
  });

  // ---------- Photo mode: drop focus/tooltip ghosts ----------
  let wasPhoto = body.classList.contains("photo");
  const photoObserver = new MutationObserver(() => {
    const photo = body.classList.contains("photo");
    if (photo === wasPhoto) return;
    wasPhoto = photo;
    if (photo) {
      const active = doc.activeElement;
      if (active && active !== doc.body && typeof active.blur === "function") active.blur();
      const audioOpen = audioPanel && audioPanel.classList.contains("is-open");
      if (audioOpen && audioBtn) audioBtn.click();
    }
  });
  photoObserver.observe(body, { attributes: true, attributeFilter: ["class"] });

  // ---------- Live aria-label mirrors ----------
  const scoreChip = doc.getElementById("score-chip");
  const scoreEl = doc.getElementById("score");
  const visitorChip = doc.getElementById("visitor-chip");
  const visitorEl = doc.getElementById("visitors");
  function mirrorLabels() {
    if (scoreChip && scoreEl) scoreChip.setAttribute("aria-label", "Carried lights: " + scoreEl.textContent.trim());
    if (visitorChip && visitorEl) visitorChip.setAttribute("aria-label", "Sky creatures spotted: " + visitorEl.textContent.trim());
  }
  const labelObserver = new MutationObserver(mirrorLabels);
  for (const el of [scoreEl, visitorEl]) {
    if (el) labelObserver.observe(el, { childList: true, characterData: true, subtree: true });
  }
  mirrorLabels();

  win.__lumenShell = {
    hideVeil,
    showVeil,
    openDrawer,
    closeDrawer,
    get drawerOpen() { return drawerOpen; },
    refreshModals: syncModals,
  };
})();
