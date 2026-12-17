// Art-direction preview bootstrap: renderer, orbit drag, style/craft tabs.

import * as THREE from "../three.module.min.js";
import { buildScene } from "./scene.js?v=3ee69e6298";
import { KITS, STYLE_INFO, CRAFT_INFO } from "./kits.js?v=7d0a0b6ee8";

const STYLE_ORDER = ["ink", "twilight", "gouache"];

function clamp(v, a, b) {
  return v < a ? a : (v > b ? b : v);
}

function makeGlowTexture() {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.22, "rgba(255,255,255,0.72)");
  g.addColorStop(0.5, "rgba(255,255,255,0.24)");
  g.addColorStop(0.78, "rgba(255,255,255,0.06)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function boot() {
  const canvas = document.getElementById("stage");
  const wrap = document.getElementById("stage-wrap");
  if (!canvas || !wrap) return;

  THREE.ColorManagement.enabled = false;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
  } catch (err) {
    document.body.classList.add("no-webgl-on");
    return;
  }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1.6, 0.1, 80);
  const glowTexture = makeGlowTexture();
  const world = buildScene(glowTexture);
  world.root.rotation.order = "YXZ";
  scene.add(world.root);

  // ---------- UI elements ----------
  const badgeLetter = document.getElementById("badge-letter");
  const badgeName = document.getElementById("badge-name");
  const styleTitle = document.getElementById("style-title");
  const styleText = document.getElementById("style-text");
  const pointsEl = document.getElementById("style-points");
  const swatchesEl = document.getElementById("swatches");
  const craftNote = document.getElementById("craft-note");
  const tabs = Array.prototype.slice.call(document.querySelectorAll("[data-style-tab]"));
  const craftBtns = Array.prototype.slice.call(document.querySelectorAll("[data-craft-btn]"));

  let styleId = "gouache";
  let craftId = "scout";
  let yaw = 0;
  let pitch = 0;
  let targetYaw = 0;
  let targetPitch = 0;
  let dragging = false;
  let pointerId = null;
  let lastX = 0;
  let lastY = 0;
  let elapsed = 0;
  let lastTime = 0;
  const reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  function setStyle(id) {
    const kit = KITS[id];
    if (!kit) return;
    styleId = id;
    const info = STYLE_INFO[id];
    document.body.dataset.style = id;
    badgeLetter.textContent = info.badge;
    badgeName.textContent = info.name;
    styleTitle.textContent = info.title;
    styleText.textContent = info.text;

    pointsEl.textContent = "";
    for (const p of info.points) {
      const li = document.createElement("li");
      const b = document.createElement("b");
      b.textContent = p[0];
      li.appendChild(b);
      li.appendChild(document.createTextNode(" — " + p[1]));
      pointsEl.appendChild(li);
    }

    swatchesEl.textContent = "";
    for (const hex of info.swatches) {
      const span = document.createElement("span");
      span.style.background = hex;
      span.title = hex;
      swatchesEl.appendChild(span);
    }

    for (const tab of tabs) {
      const on = tab.dataset.styleTab === id;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", on ? "true" : "false");
    }
    world.applyKit(kit);
  }

  function setCraft(id) {
    if (!CRAFT_INFO[id]) return;
    craftId = id;
    world.setCraft(id);
    for (const btn of craftBtns) {
      const on = btn.dataset.craftBtn === id;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
    craftNote.textContent = CRAFT_INFO[id];
  }

  for (const tab of tabs) {
    tab.addEventListener("click", function () { setStyle(tab.dataset.styleTab); });
  }
  for (const btn of craftBtns) {
    btn.addEventListener("click", function () { setCraft(btn.dataset.craftBtn); });
  }
  window.addEventListener("keydown", function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : "";
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    const idx = ["1", "2", "3"].indexOf(e.key);
    if (idx !== -1) setStyle(STYLE_ORDER[idx]);
  });

  // ---------- drag to spin ----------
  canvas.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragging = true;
    pointerId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!dragging || e.pointerId !== pointerId) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    targetYaw += dx * 0.008;
    targetPitch = clamp(targetPitch + dy * 0.0045, -0.3, 0.42);
  });
  function endDrag(e) {
    if (e.pointerId !== pointerId) return;
    dragging = false;
    pointerId = null;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    } catch (err) { /* ignore */ }
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("lostpointercapture", function (e) {
    if (e.pointerId === pointerId) {
      dragging = false;
      pointerId = null;
    }
  });
  canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); });

  // ---------- responsive framing ----------
  function resize() {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    const halfFov = (camera.fov * Math.PI) / 360;
    const dist = Math.min(20, Math.max(11.0, 4.25 / (Math.tan(halfFov) * aspect)));
    camera.position.set(0, -0.05 + Math.tan(0.2) * dist, dist);
    camera.lookAt(0, -0.05, 0);
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(function () { resize(); });
    ro.observe(wrap);
  }

  // ---------- render loop ----------
  function frame(now) {
    window.requestAnimationFrame(frame);
    if (!lastTime) lastTime = now;
    let dt = (now - lastTime) / 1000;
    lastTime = now;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    elapsed += dt;

    const ease = 1 - Math.exp(-dt * 9);
    yaw += (targetYaw - yaw) * ease;
    pitch += (targetPitch - pitch) * ease;
    const t = reduceMotion ? elapsed * 0.15 : elapsed;
    const sway = reduceMotion ? 0 : Math.sin(t * 0.24) * 0.085;
    world.root.rotation.x = pitch;
    world.root.rotation.y = yaw + sway;
    world.update(t);
    renderer.render(scene, camera);
  }

  resize();
  setStyle(styleId);
  setCraft(craftId);
  window.requestAnimationFrame(frame);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
