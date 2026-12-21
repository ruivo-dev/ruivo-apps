// Soft blob shadows: cheap grounding for airborne things without a shadow
// pass. A radial-gradient plane, aligned to the terrain normal so it hugs a
// slope, fading and growing with height above the ground.
import * as THREE from "../vendor/three.module.js";
import { heightAt } from "./world.js";

let _tex = null;
function blobTexture() {
  if (_tex) return _tex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(0,0,0,0.55)");
  g.addColorStop(0.5, "rgba(0,0,0,0.26)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  _tex = new THREE.CanvasTexture(c);
  return _tex;
}

const UP = new THREE.Vector3(0, 1, 0);
const _n = new THREE.Vector3();

export class BlobShadow {
  constructor(scene) {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.4 }),
    );
    this.mesh.renderOrder = 2;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  // x/z: world spot, height: metres above the ground, base: footprint size.
  update(x, z, height, base = 12) {
    const e = 6;
    const h0 = heightAt(x, z);
    _n.set(
      -(heightAt(x + e, z) - heightAt(x - e, z)),
      2 * e,
      -(heightAt(x, z + e) - heightAt(x, z - e)),
    ).normalize();
    this.mesh.quaternion.setFromUnitVectors(UP, _n);
    this.mesh.position.set(x, h0 + 1.1, z);
    this.mesh.scale.setScalar(base * (1 + Math.min(height, 220) * 0.01));
    this.mesh.material.opacity = Math.max(0.06, 0.42 - height * 0.0016);
  }
}
