// Avalanche visual for the Blood render layer.
//
// Purely presentational: the chase simulation (front z, gap, speed, ride band,
// bury/outrun rules) lives in the Blood core and arrives each frame as
// snapshot/viewState numbers. This class only turns them into a rolling wall
// of powder puffs hugging the valley floor behind the pilot.
//
// Compared to Summit Rush's Avalanche it owns no DOM overlay or HUD chip (the
// Blood host draws its own HUD) and no simulation state.
import * as THREE from "../vendor/three.module.js";
import { centerX, heightAt } from "./world.js";

const PUFFS = 56;
const WALL_SPAN = 330; // half-width of the wall in metres
const WALL_HEIGHT = 150;

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function puffTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const rand = mulberry32(7);
  for (let i = 0; i < 18; i++) {
    const x = 128 * (0.2 + rand() * 0.6);
    const y = 128 * (0.25 + rand() * 0.5);
    const r = 128 * (0.14 + rand() * 0.24);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.68)");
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
  constructor(scene, { count = PUFFS } = {}) {
    this.scene = scene;
    this.active = false;
    this.ride = 0;
    this.gap = 150;
    this.frontZ = 0;
    this.tex = puffTexture();
    this.mat = new THREE.SpriteMaterial({
      map: this.tex,
      color: 0xf4f8ff,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      fog: true,
    });
    // A second, bluer/brighter material for the leading face so the wall
    // reads as a wall instead of a uniform fog bank.
    this.frontMat = new THREE.SpriteMaterial({
      map: this.tex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      fog: true,
    });
    this.group = new THREE.Group();
    this.group.name = "avalanche";
    this.group.visible = false;
    scene.add(this.group);

    const rand = mulberry32(1337);
    this.puffs = [];
    for (let i = 0; i < count; i++) {
      const front = i < count * 0.4;
      const sp = new THREE.Sprite(front ? this.frontMat : this.mat);
      sp.userData = {
        ox: (rand() * 2 - 1) * WALL_SPAN,
        oy: rand() * WALL_HEIGHT,
        // The wall face is at frontZ; powder billows behind it (+Z, away from
        // the run direction) so the chase camera is never swallowed by a puff
        // floating in front of the avalanche front.
        oz: front ? rand() * 10 : 8 + rand() * 70,
        phase: rand() * Math.PI * 2,
        scale: (front ? 95 : 85) + rand() * (front ? 130 : 150),
        speed: 0.75 + rand() * 0.6,
      };
      sp.scale.setScalar(sp.userData.scale);
      this.puffs.push(sp);
      this.group.add(sp);
    }
    // Low rolling snow bank along the foot of the wall.
    const bankGeo = new THREE.PlaneGeometry(1, 1, 24, 2);
    bankGeo.rotateX(-Math.PI / 2);
    this.bankMat = new THREE.MeshBasicMaterial({
      map: this.tex,
      color: 0xf2f8ff,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    });
    this.bank = new THREE.Mesh(bankGeo, this.bankMat);
    this.bank.scale.set(WALL_SPAN * 2.4, 1, 70);
    this.group.add(this.bank);
  }

  /**
   * @param {object} s
   * @param {boolean} s.active  avalanche active
   * @param {number} s.gap      wall lead in metres (front_z - player_z)
   * @param {number} s.playerZ  player z
   * @param {number} s.ride     0..1 pressure-ride strength
   * @param {number} s.time     world time
   */
  update({ active, gap, playerZ, ride, time }) {
    this.active = !!active;
    this.gap = gap;
    this.ride = ride || 0;
    this.group.visible = this.active;
    if (!this.active) return;

    this.frontZ = playerZ + gap;
    const z = this.frontZ;
    const cx = centerX(z);
    this.group.position.set(0, 0, 0);

    for (const sp of this.puffs) {
      const u = sp.userData;
      const x = cx + u.ox;
      const zz = z + u.oz + Math.sin(time * 1.3 + u.phase) * 10;
      const ground = heightAt(x, zz);
      const rise = Math.sin(time * 2.1 * u.speed + u.phase) * 9;
      sp.position.set(x, Math.max(ground + 18, ground + u.oy + 28 + rise), zz);
      const s = u.scale * (0.86 + Math.sin(time * 1.7 * u.speed + u.phase) * 0.15);
      sp.scale.setScalar(s);
    }
    // Snow bank hugs the valley floor and gets brighter as the wall nears.
    this.bank.position.set(cx, heightAt(cx, z) + 6 + Math.sin(time * 2.4) * 2, z + 18);
    this.bankMat.opacity = 0.55 + Math.min(0.35, this.ride * 0.35);
  }

  dispose() {
    this.scene.remove(this.group);
    for (const sp of this.puffs) sp.userData = null;
    this.puffs.length = 0;
    this.bank.geometry.dispose();
    this.bankMat.dispose();
    this.tex.dispose();
    this.mat.dispose();
    this.frontMat.dispose();
  }
}
