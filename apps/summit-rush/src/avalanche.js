// Avalanche set piece: a rolling wall of snow chases the player down one
// stretch of the mountain. Outrun it for a bonus, or get buried.
//
// Self-contained: builds its own billboard wall and HUD/whiteout overlay, so
// integration is just `new Avalanche(scene, world)` + `update(dt, player)`.
import * as THREE from "../vendor/three.module.js";
import { centerX, heightAt } from "./world.js";

const PUFFS = 46;
const WALL_SPAN = 520; // half-width of the wall
const WALL_HEIGHT = 130;

function puffTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const rand = (() => { let s = 7; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  for (let i = 0; i < 18; i++) {
    const x = 128 * (0.2 + rand() * 0.6);
    const y = 128 * (0.25 + rand() * 0.5);
    const r = 128 * (0.14 + rand() * 0.24);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.65)");
    g.addColorStop(0.55, "rgba(245,250,255,0.28)");
    g.addColorStop(1, "rgba(240,248,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Avalanche {
  constructor(scene, world, { startF = 0.32, endF = 0.66, speed = 46 } = {}) {
    this.world = world;
    this.speed = speed;
    this.active = false;
    this.done = false;
    this.caught = false;
    this.outran = false;
    this.justStarted = false;
    this.frontZ = 0;
    this.distance = 0; // metres between the player and the wall (negative = buried)
    this.startZ = world.finishZ + (60 - world.finishZ) * (1 - startF);
    this.endZ = world.finishZ + (60 - world.finishZ) * (1 - endF);

    const tex = puffTexture();
    this.mat = new THREE.SpriteMaterial({
      map: tex,
      color: 0xf4f8ff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.puffs = [];
    for (let i = 0; i < PUFFS; i++) {
      const sp = new THREE.Sprite(this.mat);
      sp.userData = {
        ox: (Math.random() * 2 - 1) * WALL_SPAN,
        oy: Math.random() * WALL_HEIGHT,
        phase: Math.random() * Math.PI * 2,
        scale: 90 + Math.random() * 160,
      };
      sp.scale.setScalar(sp.userData.scale);
      this.puffs.push(sp);
      this.group.add(sp);
    }

    // Screen overlay: a powder whiteout plus the distance meter.
    this.overlay = document.createElement("div");
    this.overlay.id = "avalanche-overlay";
    this.overlay.style.cssText =
      "position:fixed;inset:0;pointer-events:none;z-index:5;opacity:0;" +
      "background:radial-gradient(ellipse at 50% 120%, rgba(240,248,255,0.55), rgba(240,248,255,0) 60%);" +
      "transition:opacity 0.25s linear;";
    this.meter = document.createElement("div");
    this.meter.style.cssText =
      "position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:6;pointer-events:none;" +
      "font:800 13px/1 ui-sans-serif,system-ui;letter-spacing:0.14em;color:#eaf4ff;" +
      "text-shadow:0 0 14px rgba(120,180,255,0.9);display:none;";
    document.body.append(this.overlay, this.meter);
    this.time = 0;
  }

  update(dt, player) {
    if (this.done) return;
    this.time += dt;

    if (!this.active) {
      if (player.pos.z < this.startZ) {
        this.active = true;
        this.justStarted = true;
        this.frontZ = player.pos.z + 240;
        this.group.visible = true;
      } else {
        return;
      }
    }

    // The wall rolls downhill at a steady pace.
    this.frontZ -= this.speed * dt;
    this.distance = player.pos.z - this.frontZ; // < 0 means the wall is ahead of you

    if (this.distance < 6 && !this.caught) {
      this.caught = true;
      this.done = true;
    }
    if (this.frontZ < this.endZ) {
      this.done = true;
      this.outran = !this.caught;
    }

    // Billboard wall hugging the valley floor.
    const cx = centerX(this.frontZ);
    for (const sp of this.puffs) {
      const u = sp.userData;
      const x = cx + u.ox;
      const z = this.frontZ + Math.sin(this.time * 1.3 + u.phase) * 18;
      const ground = heightAt(x, z);
      sp.position.set(
        x,
        ground + u.oy + Math.sin(this.time * 2.1 + u.phase) * 8 + 24,
        z,
      );
      sp.scale.setScalar(u.scale * (0.85 + Math.sin(this.time * 1.7 + u.phase) * 0.15));
    }

    // Proximity feedback: whiteout grows and the meter ticks as it closes in.
    const prox = THREE.MathUtils.clamp(1 - Math.abs(this.distance) / 320, 0, 1);
    this.overlay.style.opacity = this.caught ? "1" : (prox * 0.9).toFixed(2);
    this.meter.style.display = "block";
    this.meter.textContent = this.caught
      ? "BURIED"
      : `AVALANCHE · ${Math.max(0, Math.round(this.distance))} m`;
  }

  dispose() {
    this.group.removeFromParent();
    for (const sp of this.puffs) sp.material.dispose();
    this.mat.map?.dispose();
    this.mat.dispose();
    this.overlay.remove();
    this.meter.remove();
  }
}
