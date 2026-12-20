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
const CATCH_GAP = 6; // metres of lead left when the wall buries you
const SPAWN_BEHIND = 200; // how far behind the wall starts
const WHITEOUT_RANGE = 140; // gap at which the powder whiteout starts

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
    this.gap = 0; // metres of lead over the wall (negative = buried)
    this.ride = 0; // 0..1 pressure-ride strength while the wall is close
    this._prevGap = 0;
    this._closing = 0; // smoothed closing rate, m/s (positive = wall gaining)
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

    // Screen overlay: a powder whiteout plus the chase indicator.
    this.overlay = document.createElement("div");
    this.overlay.id = "avalanche-overlay";
    this.overlay.style.cssText =
      "position:fixed;inset:0;pointer-events:none;z-index:5;opacity:0;" +
      "background:radial-gradient(ellipse at 50% 120%, rgba(240,248,255,0.55), rgba(240,248,255,0) 60%);" +
      "transition:opacity 0.25s linear;";

    this.chip = document.createElement("div");
    this.chip.id = "avalanche-meter";
    this.chip.className = "av-meter is-safe";
    this.chip.setAttribute("aria-hidden", "true");
    this.chip.innerHTML =
      '<div class="av-head"><span class="av-title">Avalanche</span>' +
      '<span class="av-gap">200 m</span></div>' +
      '<div class="av-track"><div class="av-fill"></div></div>' +
      '<div class="av-state">Behind you</div>';
    this._gapEl = this.chip.querySelector(".av-gap");
    this._fillEl = this.chip.querySelector(".av-fill");
    this._stateEl = this.chip.querySelector(".av-state");

    document.body.append(this.overlay, this.chip);
    this.time = 0;
  }

  update(dt, player) {
    this.time += dt;

    // A crash or the finish line ends the chase too; don't leave the
    // indicator or whiteout hanging over the outro.
    if (!this.done && (player.finished || !player.alive)) this.done = true;

    if (!this.done) {
      if (!this.active) {
        if (player.pos.z < this.startZ) {
          this.active = true;
          this.justStarted = true;
          this.frontZ = player.pos.z + SPAWN_BEHIND;
          this.gap = SPAWN_BEHIND;
          this._prevGap = SPAWN_BEHIND;
          this.group.visible = true;
        } else {
          return;
        }
      }

      // The wall rolls downhill at a steady pace.
      this.frontZ -= this.speed * dt;
      // Positive gap = the wall is behind you, negative = it is past you.
      this.gap = this.frontZ - player.pos.z;
      // Pressure-ride band: the closer the wall, the stronger the reward.
      this.ride = this.caught ? 0 : THREE.MathUtils.clamp(1 - Math.max(0, this.gap) / 90, 0, 1);

      if (this.gap < CATCH_GAP && !this.caught) {
        this.caught = true;
        this.done = true;
      }
      if (this.frontZ < this.endZ) {
        this.done = true;
        this.outran = !this.caught;
        this.ride = 0;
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

      // Proximity feedback: the whiteout only bites once it is actually close.
      const prox = THREE.MathUtils.clamp(1 - this.gap / WHITEOUT_RANGE, 0, 1);
      this.overlay.style.opacity = this.caught ? "1" : (Math.pow(prox, 1.5) * 0.85).toFixed(2);
    }

    this.#syncIndicator(dt);
  }

  // HUD: how much lead is left, whether it is gaining, and a danger bar.
  #syncIndicator(dt) {
    if (!this.active) return;
    const gap = Math.max(0, this.gap);
    const rate = dt > 0 ? (this._prevGap - gap) / dt : 0;
    this._prevGap = gap;
    this._closing += ((rate || 0) - this._closing) * (1 - Math.exp(-4 * dt));

    const danger = gap < 55;
    const warn = !danger && gap < 120;
    const riding = !this.caught && !this.outran && this.ride > 0.45;
    this.chip.classList.toggle("is-danger", danger && !this.caught);
    this.chip.classList.toggle("is-warn", warn);
    this.chip.classList.toggle("is-safe", !danger && !warn);
    this.chip.classList.toggle("is-riding", riding);

    this._gapEl.textContent = `${Math.round(gap)} m`;
    this._fillEl.style.width = `${Math.round(THREE.MathUtils.clamp(1 - gap / 220, 0.03, 1) * 100)}%`;

    let state;
    if (this.caught) state = "Buried";
    else if (this.outran) state = "Outran it";
    else if (riding) state = "Riding the wave";
    else if (this._closing > 2) state = "Closing in";
    else if (this._closing < -2) state = "Pulling away";
    else state = "Behind you";
    this._stateEl.textContent = state;

    if (this.done && !this.caught) this.overlay.style.opacity = "0";
    this.chip.style.opacity = this.done ? "0" : "1";
  }

  dispose() {
    this.group.removeFromParent();
    for (const sp of this.puffs) sp.material.dispose();
    this.mat.map?.dispose();
    this.mat.dispose();
    this.overlay.remove();
    this.chip.remove();
  }
}
