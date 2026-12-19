// Renders each flyer model to a small transparent PNG (data URL) so the menu
// can show actual portraits instead of letter placeholders. Falls back to an
// empty map if WebGL is unavailable - the UI degrades to colored avatars.
import * as THREE from "../vendor/three.module.js";
import { createFlyerModel, disposeFlyerModel } from "./models.js";

export function renderFlyerPortraits(characters, size = 320, colorFor = null) {
  const out = {};
  let renderer = null;
  try {
    const canvas = document.createElement("canvas");
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(4.4, 3.0, -6.4);
    camera.lookAt(0, -0.1, 0.2);

    scene.add(new THREE.HemisphereLight(0xdfeeff, 0x4a3a2c, 1.5));
    const key = new THREE.DirectionalLight(0xfff0d8, 3.2);
    key.position.set(-4, 6, -5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fb4ff, 2.0);
    rim.position.set(5, 2, 4);
    scene.add(rim);

    for (const c of characters) {
      const model = createFlyerModel(c, colorFor ? colorFor(c) : null);
      // Hero pose: nose down a touch, wings square to the camera.
      model.rotation.set(0.22, 0.35, 0.12);
      model.position.set(0, 0.1, 0);
      scene.add(model);
      renderer.render(scene, camera);
      out[c.id] = canvas.toDataURL("image/png");
      scene.remove(model);
      disposeFlyerModel(model);
    }
  } catch {
    // No WebGL / context limit: the UI falls back to colored avatars.
  } finally {
    try { renderer?.dispose(); } catch { /* ignore */ }
  }
  return out;
}
