/**
 * experiments/flora/main.js — standalone flora v2 prototype page controller.
 *
 * Camera: pointer-drag orbit, wheel zoom, WASD/QE pan; press F to toggle
 * free-flight (WASD/QE move the camera, drag looks around). Debug hooks on
 * window.__floraDebug (ready, stats, renderAt, setCamera, focusHero, pause)
 * make headless validation deterministic.
 */
import * as THREE from "../../apps/lumen-drift/three.module.min.js";
import { createFloraPrototype } from "./prototype.js";

const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

// Painted dusk-warm sky gradient as background.
const skyCanvas = document.createElement("canvas");
skyCanvas.width = 4;
skyCanvas.height = 256;
{
  const ctx = skyCanvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, "#9fb5b6");
  grad.addColorStop(0.48, "#c7d0bf");
  grad.addColorStop(1.0, "#e7dfc4");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 256);
}
const skyTex = new THREE.CanvasTexture(skyCanvas);
skyTex.colorSpace = THREE.SRGBColorSpace;
scene.background = skyTex;

const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.25, 700);

// ---------- Orbit / free-flight camera ----------
const view = {
  mode: "orbit", // "orbit" | "fly"
  target: new THREE.Vector3(2, 7, -8),
  yaw: 0.62,
  pitch: 0.3,
  distance: 64,
  flyPos: new THREE.Vector3(0, 18, 70),
  flySpeed: 16,
};
const keys = new Set();
const drag = { active: false, x: 0, y: 0 };

function applyOrbitCamera() {
  const cp = Math.cos(view.pitch);
  camera.position.set(
    view.target.x + Math.sin(view.yaw) * cp * view.distance,
    view.target.y + Math.sin(view.pitch) * view.distance,
    view.target.z + Math.cos(view.yaw) * cp * view.distance,
  );
  camera.lookAt(view.target);
}

function applyFlyCamera() {
  const dir = new THREE.Vector3(
    -Math.sin(view.yaw) * Math.cos(view.pitch),
    Math.sin(view.pitch),
    -Math.cos(view.yaw) * Math.cos(view.pitch),
  );
  camera.position.copy(view.flyPos);
  camera.lookAt(view.flyPos.clone().add(dir));
}

function updateCameraFromControls(dt) {
  const move = new THREE.Vector3();
  if (keys.has("KeyW")) move.z += 1;
  if (keys.has("KeyS")) move.z -= 1;
  if (keys.has("KeyD")) move.x += 1;
  if (keys.has("KeyA")) move.x -= 1;
  if (keys.has("KeyE")) move.y += 1;
  if (keys.has("KeyQ")) move.y -= 1;
  const boost = keys.has("ShiftLeft") || keys.has("ShiftRight") ? 3.2 : 1;
  if (view.mode === "orbit") {
    const fwd = new THREE.Vector3(-Math.sin(view.yaw), 0, -Math.cos(view.yaw));
    const right = new THREE.Vector3(Math.cos(view.yaw), 0, -Math.sin(view.yaw));
    const step = 12 * dt * boost;
    view.target.addScaledVector(fwd, move.z * step);
    view.target.addScaledVector(right, move.x * step);
    view.target.y = clamp(view.target.y + move.y * step, 0.5, 120);
    applyOrbitCamera();
  } else {
    const fwd = new THREE.Vector3(
      -Math.sin(view.yaw) * Math.cos(view.pitch),
      Math.sin(view.pitch),
      -Math.cos(view.yaw) * Math.cos(view.pitch),
    );
    const right = new THREE.Vector3(Math.cos(view.yaw), 0, -Math.sin(view.yaw));
    const step = view.flySpeed * dt * boost;
    view.flyPos.addScaledVector(fwd, move.z * step);
    view.flyPos.addScaledVector(right, move.x * step);
    view.flyPos.y += move.y * step;
    applyFlyCamera();
  }
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

async function init() {
  const prototype = await createFloraPrototype(THREE, {
    pixelRatio: renderer.getPixelRatio(),
  });
  scene.add(prototype.group);
  scene.fog = new THREE.Fog(prototype.fogColor, prototype.fogNear, prototype.fogFar);

  let paused = false;
  let time = 0;
  let lastNow = performance.now();
  let lastHud = 0;

  frameHeroesWide();
  prototype.updateTime(time);

  function renderFrame() {
    prototype.rebuildRings(camera.position);
    prototype.updateTime(time);
    renderer.render(scene, camera);
  }

  // ---------- DOM wiring ----------
  const hudEl = document.getElementById("hud");
  const statsEl = document.getElementById("stats");
  const modeBtn = document.getElementById("mode-btn");
  const presetBtns = document.querySelectorAll("[data-preset]");

  function setMode(mode) {
    if (mode === view.mode) return;
    if (mode === "fly") {
      view.flyPos.copy(camera.position);
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      view.yaw = Math.atan2(-dir.x, -dir.z);
      view.pitch = Math.asin(clamp(dir.y, -1, 1));
      view.mode = "fly";
    } else {
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      view.target.copy(camera.position).addScaledVector(dir, 26);
      view.yaw = Math.atan2(camera.position.x - view.target.x, camera.position.z - view.target.z);
      view.pitch = clamp(Math.asin((camera.position.y - view.target.y) / view.distance), -1.2, 1.2);
      view.mode = "orbit";
    }
    if (modeBtn) modeBtn.textContent = view.mode === "orbit" ? "Orbit · F for fly" : "Fly · F for orbit";
  }

  function setCamera(position, target) {
    view.mode = "debug";
    if (position) camera.position.set(position[0], position[1], position[2]);
    if (target) camera.lookAt(target[0], target[1], target[2]);
    prototype.rebuildRings(camera.position, true);
  }

  function focusHero(speciesId, index = 0, distance = 26, azimuth = 0.7, elevation = 0.32) {
    const heroes = prototype.getHeroInstances();
    const pool = speciesId ? heroes.filter((h) => h.species === speciesId) : heroes;
    if (!pool.length) return null;
    const h = pool[((index % pool.length) + pool.length) % pool.length];
    const cx = h.x + Math.sin(azimuth) * Math.cos(elevation) * distance;
    const cz = h.z + Math.cos(azimuth) * Math.cos(elevation) * distance;
    const cy = h.y + h.height * 0.45 + Math.sin(elevation) * distance;
    setCamera([cx, cy, cz], [h.x, h.y + h.height * 0.48, h.z]);
    return h;
  }

  function frameHeroesWide() {
    const heroes = prototype.getHeroInstances();
    if (!heroes.length) return;
    let best = heroes[0];
    let bestScore = -1;
    for (const h of heroes) {
      let score = 0;
      for (const o of heroes) {
        const d = Math.hypot(o.x - h.x, o.z - h.z);
        if (d > 8 && d < 110) score += 110 / (d + 10);
      }
      if (score > bestScore) { bestScore = score; best = h; }
    }
    view.mode = "orbit";
    view.target.set(best.x, best.y + best.height * 0.52, best.z);
    view.yaw = 0.64;
    view.pitch = 0.27;
    view.distance = 54;
    applyOrbitCamera();
    prototype.rebuildRings(camera.position, true);
  }

  function preset(name) {
    if (name === "wide") {
      frameHeroesWide();
    } else if (name === "hero") {
      focusHero("parasolTree", 0, 24, 0.75, 0.24);
    } else if (name === "ground") {
      // Look along the moist river corridor from low altitude.
      const tx = 24, tz = 8;
      setCamera([tx - 16, prototype.terrain.heightAt(tx, tz) + 3.2, tz + 12], [tx, prototype.terrain.heightAt(tx, tz) + 1.4, tz]);
    } else if (name === "lod") {
      const h = focusHero("parasolTree", 0, 52, 0.7, 0.62);
      if (h) {
        view.mode = "debug";
        camera.position.set(h.x + 30, h.y + 34, h.z + 44);
        camera.lookAt(h.x, h.y + 4, h.z);
        prototype.rebuildRings(camera.position, true);
      }
    }
    renderFrame();
    updateHud(true);
  }

  function collectStats() {
    renderer.render(scene, camera);
    const info = renderer.info.render;
    return {
      ...prototype.stats(),
      camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z, mode: view.mode },
      render: { calls: info.calls, triangles: info.triangles, points: info.points, lines: info.lines },
      visibility: { paused, time },
    };
  }

  function updateHud(force) {
    const now = performance.now();
    if (!force && now - lastHud < 250) return;
    lastHud = now;
    const s = collectStats();
    if (statsEl) {
      statsEl.textContent =
        `instances ${s.totalInstances} · LOD rings near ${s.rings.near.total} / mid ${s.rings.mid.total} / far ${s.rings.far.total} · ` +
        `flora draw calls ${s.rings.near.meshes + s.rings.mid.meshes + (s.rings.far.points ? 1 : 0)} · ` +
        `scene calls ${s.render.calls} · tris ${s.render.triangles.toLocaleString()} · t=${time.toFixed(2)}s`;
    }
    if (hudEl) hudEl.classList.toggle("paused", paused);
  }

  // ---------- Input ----------
  canvas.addEventListener("pointerdown", (e) => {
    drag.active = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointerup", (e) => {
    drag.active = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag.active) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    view.yaw -= dx * 0.005;
    view.pitch = clamp(view.pitch + dy * 0.004, -0.35, 1.35);
    if (view.mode === "debug") {
      view.mode = "orbit";
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      view.target.copy(camera.position).addScaledVector(dir, 26);
      view.distance = 40;
    }
    if (view.mode === "orbit") applyOrbitCamera();
    else applyFlyCamera();
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (view.mode === "orbit" || view.mode === "debug") {
      if (view.mode === "debug") { setMode("orbit"); }
      view.distance = clamp(view.distance * Math.exp(e.deltaY * 0.001), 7, 190);
      applyOrbitCamera();
    } else {
      view.flySpeed = clamp(view.flySpeed * Math.exp(-e.deltaY * 0.001), 4, 60);
    }
  }, { passive: false });
  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
    keys.add(e.code);
    if (e.code === "KeyF") setMode(view.mode === "fly" ? "orbit" : "fly");
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => keys.clear());
  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });
  if (modeBtn) modeBtn.addEventListener("click", () => setMode(view.mode === "fly" ? "orbit" : "fly"));
  presetBtns.forEach((btn) => btn.addEventListener("click", () => preset(btn.dataset.preset)));

  // ---------- Debug API ----------
  const debug = {
    ready: true,
    THREE,
    scene,
    renderer,
    camera,
    prototype,
    terrain: prototype.terrain,
    pause(value) { paused = !!value; return paused; },
    setTime(t) { time = Number(t) || 0; prototype.updateTime(time); return time; },
    setCamera(position, target) {
      setCamera(position, target);
      return collectStats();
    },
    focusHero(speciesId, index, distance, azimuth, elevation) {
      const h = focusHero(speciesId, index, distance, azimuth, elevation);
      renderFrame();
      return { hero: h, stats: collectStats() };
    },
    preset(name) { preset(name); return collectStats(); },
    renderAt(t) {
      time = Number(t) || 0;
      prototype.updateTime(time);
      renderFrame();
      return collectStats();
    },
    stats() { return collectStats(); },
    getHeroes() { return prototype.getHeroInstances(); },
    getSpecies(id) { return prototype.getSpeciesPositions(id); },
    setMode(mode) { setMode(mode); renderFrame(); return view.mode; },
  };
  window.__floraDebug = debug;

  renderFrame();
  updateHud(true);
  window.__floraReady = true;

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    if (paused) return;
    time += dt;
    updateCameraFromControls(dt);
    if (view.mode === "orbit") applyOrbitCamera();
    else if (view.mode === "fly") applyFlyCamera();
    renderFrame();
    updateHud(false);
  }
  requestAnimationFrame(loop);
}

init().catch((err) => {
  console.error("flora prototype init failed:", err);
  const statsEl = document.getElementById("stats");
  if (statsEl) statsEl.textContent = "init failed: " + err.message;
  window.__floraError = String(err && err.stack || err);
});
