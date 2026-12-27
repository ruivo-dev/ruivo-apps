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
 * While frozen (LD-020) the camera orbits the ship: drag to orbit,
 * scroll or pinch to zoom. Pass `camera` and `getTarget` (a {x,y,z}-like
 * object, e.g. the ship position) to enable it; call `applyOrbit()` right
 * before rendering in the frozen branch. The PNG export is unaffected: it
 * renders whatever the orbit camera currently shows, HUD is DOM-only.
 *
 * Keys: P toggles photo mode, Esc exits, Enter saves the PNG while active.
 * Returns { active, setActive, toggle, capture, button, applyOrbit, getOrbit }.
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

const HINT_DESKTOP = "Drag to orbit \u00b7 scroll to zoom \u00b7 Enter saves \u00b7 P exits";
const HINT_TOUCH = "Drag to orbit \u00b7 pinch to zoom \u00b7 P exits";

// Orbit/zoom limits while frozen (LD-020). Distances are world units.
const ORBIT = {
  minDistance: 4.5,
  maxDistance: 34,
  minPitch: -0.3,
  maxPitch: 1.3,
  dragYaw: 0.0062,
  dragPitch: 0.0048,
  zoomStep: 0.0012,
  focusHeight: 1.1,
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createPhotoMode(deps = {}) {
  const canvas = deps.canvas || null;
  const camera = deps.camera || null;
  const getTarget = typeof deps.getTarget === "function" ? deps.getTarget : () => null;
  const render = typeof deps.render === "function" ? deps.render : () => {};
  const isStarted = typeof deps.isStarted === "function" ? deps.isStarted : () => true;
  const onToggle = typeof deps.onToggle === "function" ? deps.onToggle : () => {};

  let active = false;
  let savedTimer = 0;
  let photoFov = 0;
  let savedFov = null;
  let coarse = false;
  try {
    coarse = typeof window !== "undefined" && typeof window.matchMedia === "function"
      && window.matchMedia("(pointer: coarse)").matches;
  } catch (err) { coarse = false; }
  const hintText = () => (coarse ? HINT_TOUCH : HINT_DESKTOP);

  // Orbit state: yaw around the target, pitch above it, distance out.
  const orbit = { yaw: 0, pitch: 0.16, distance: 14 };
  const pointers = new Map(); // pointerId -> { x, y, lastX, lastY }
  let pinchDist = 0;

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
  let fovInput = null;
  let fovOut = null;

  if (hasDom) {
    bar = document.createElement("div");
    bar.id = "photo-bar";
    bar.className = "photo-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Photo mode");

    hintEl = document.createElement("span");
    hintEl.className = "photo-hint";
    hintEl.setAttribute("aria-live", "polite");
    hintEl.textContent = hintText();

    const fovLabel = document.createElement("label");
    fovLabel.className = "photo-fov";
    fovLabel.setAttribute("for", "photo-fov");
    fovLabel.appendChild(document.createTextNode("FOV"));
    fovInput = document.createElement("input");
    fovInput.id = "photo-fov";
    fovInput.type = "range";
    fovInput.min = "35";
    fovInput.max = "95";
    fovInput.step = "1";
    fovInput.value = "72";
    fovInput.setAttribute("aria-label", "Field of view");
    fovOut = document.createElement("span");
    fovOut.className = "photo-fov-val";
    fovOut.textContent = "72\u00b0";
    fovInput.addEventListener("input", () => {
      photoFov = Math.max(35, Math.min(95, Number(fovInput.value) || 72));
      if (fovOut) fovOut.textContent = Math.round(photoFov) + "\u00b0";
      if (camera && active) {
        camera.fov = photoFov;
        camera.updateProjectionMatrix();
      }
    });
    fovLabel.appendChild(fovInput);
    fovLabel.appendChild(fovOut);

    const rule = document.createElement("span");
    rule.className = "photo-rule";
    rule.setAttribute("aria-hidden", "true");

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "photo-action primary";
    saveBtn.textContent = "Save PNG";
    saveBtn.setAttribute("aria-label", "Save PNG (Enter)");
    saveBtn.addEventListener("click", () => capture());

    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.className = "photo-action";
    exitBtn.textContent = "Exit";
    exitBtn.setAttribute("aria-label", "Exit photo mode");
    exitBtn.addEventListener("click", () => setActive(false));

    bar.appendChild(hintEl);
    bar.appendChild(fovLabel);
    bar.appendChild(rule);
    bar.appendChild(saveBtn);
    bar.appendChild(exitBtn);
    document.body.appendChild(bar);
  }

  function flashSaved() {
    if (!hintEl) return;
    hintEl.textContent = "Postcard saved to downloads";
    if (hasWindow) {
      window.clearTimeout(savedTimer);
      savedTimer = window.setTimeout(() => {
        if (hintEl) hintEl.textContent = hintText();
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

  // ---------- Orbit / zoom while frozen (LD-020) ----------
  function targetPoint() {
    const t = getTarget();
    return t && typeof t.x === "number" ? t : null;
  }

  // Enter photo mode from wherever the chase camera currently is, so the
  // first frame is seamless and dragging starts from the current view.
  function syncOrbitFromCamera() {
    const t = targetPoint();
    if (!camera || !t) return;
    const ox = camera.position.x - t.x;
    const oy = camera.position.y - (t.y + ORBIT.focusHeight);
    const oz = camera.position.z - t.z;
    const dist = Math.hypot(ox, oy, oz);
    orbit.distance = clamp(dist || 14, ORBIT.minDistance, ORBIT.maxDistance);
    orbit.yaw = Math.atan2(ox, oz);
    orbit.pitch = clamp(Math.asin(clamp(oy / orbit.distance, -1, 1)), ORBIT.minPitch, ORBIT.maxPitch);
  }

  function applyOrbit() {
    if (!active || !camera) return false;
    const t = targetPoint();
    if (!t) return false;
    const ty = t.y + ORBIT.focusHeight;
    const cp = Math.cos(orbit.pitch);
    camera.position.set(
      t.x + Math.sin(orbit.yaw) * cp * orbit.distance,
      ty + Math.sin(orbit.pitch) * orbit.distance,
      t.z + Math.cos(orbit.yaw) * cp * orbit.distance
    );
    camera.lookAt(t.x, ty, t.z);
    if (photoFov > 0 && Math.abs(camera.fov - photoFov) > 0.001) {
      camera.fov = photoFov;
      camera.updateProjectionMatrix();
    }
    return true;
  }

  function pointerDistance() {
    const pts = [];
    pointers.forEach((p) => pts.push(p));
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  function onOrbitDown(e) {
    if (!active || !canvas) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    pinchDist = pointers.size >= 2 ? pointerDistance() : 0;
  }

  function onOrbitMove(e) {
    if (!active) return;
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.lastX;
    const dy = e.clientY - p.lastY;
    p.x = e.clientX;
    p.y = e.clientY;
    p.lastX = e.clientX;
    p.lastY = e.clientY;
    if (pointers.size === 1) {
      orbit.yaw -= dx * ORBIT.dragYaw;
      orbit.pitch = clamp(orbit.pitch + dy * ORBIT.dragPitch, ORBIT.minPitch, ORBIT.maxPitch);
    } else if (pointers.size >= 2) {
      const d = pointerDistance();
      if (pinchDist > 0 && d > 0) {
        // Spreading the fingers (d grows) pulls the camera in.
        orbit.distance = clamp(orbit.distance * (pinchDist / d), ORBIT.minDistance, ORBIT.maxDistance);
      }
      pinchDist = d;
      e.preventDefault();
    }
  }

  function onOrbitUp(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    pinchDist = pointers.size >= 2 ? pointerDistance() : 0;
    // Re-anchor the remaining pointer so lifting one finger never jumps the view.
    pointers.forEach((p, id) => {
      if (id !== e.pointerId) {
        p.lastX = p.x;
        p.lastY = p.y;
      }
    });
  }

  function onOrbitWheel(e) {
    if (!active) return;
    e.preventDefault();
    orbit.distance = clamp(
      orbit.distance * Math.exp(e.deltaY * ORBIT.zoomStep),
      ORBIT.minDistance,
      ORBIT.maxDistance
    );
  }

  if (canvas) {
    canvas.addEventListener("pointerdown", onOrbitDown);
    canvas.addEventListener("pointermove", onOrbitMove);
    canvas.addEventListener("pointerup", onOrbitUp);
    canvas.addEventListener("pointercancel", onOrbitUp);
    canvas.addEventListener("lostpointercapture", onOrbitUp);
    canvas.addEventListener("wheel", onOrbitWheel, { passive: false });
  }

  function setActive(v) {
    const next = !!v && hasDom;
    if (next === active) return;
    active = next;
    pointers.clear();
    pinchDist = 0;
    if (active) {
      syncOrbitFromCamera();
      if (camera) {
        savedFov = camera.fov;
        photoFov = Math.max(35, Math.min(95, Math.round(camera.fov || 72)));
        if (fovInput) fovInput.value = String(photoFov);
        if (fovOut) fovOut.textContent = Math.round(photoFov) + "\u00b0";
      }
    } else if (camera && savedFov != null) {
      // Restore the chase-camera field of view on exit.
      camera.fov = savedFov;
      camera.updateProjectionMatrix();
      savedFov = null;
      photoFov = 0;
    }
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
    applyOrbit,
    getOrbit: () => ({ yaw: orbit.yaw, pitch: orbit.pitch, distance: orbit.distance }),
  };
}

export default createPhotoMode;
