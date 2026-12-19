// Alpine sky dome, sun and lights.
import * as THREE from "../vendor/three.module.js";

export const HORIZON = new THREE.Color(0xbcd2e8);
export const ZENITH = new THREE.Color(0x3d6ea8);
export const SUN_DIR = new THREE.Vector3(-0.35, 0.55, 0.75).normalize();

export function createSky(scene) {
  const geo = new THREE.SphereGeometry(5600, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uHorizon: { value: HORIZON.clone() },
      uZenith: { value: ZENITH.clone() },
      uSunDir: { value: SUN_DIR.clone() },
      uSunColor: { value: new THREE.Color(0xfff2d0) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uHorizon;
      uniform vec3 uZenith;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
        // warm haze near the horizon
        col = mix(vec3(0.93, 0.90, 0.86), col, smoothstep(-0.02, 0.18, dir.y));
        // sun glow
        float s = max(dot(dir, uSunDir), 0.0);
        col += uSunColor * (pow(s, 350.0) * 1.2 + pow(s, 18.0) * 0.22 + pow(s, 3.0) * 0.05);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.frustumCulled = false;
  scene.add(dome);

  scene.fog = new THREE.Fog(HORIZON, 500, 3400);

  const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5a4a38, 0.9);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
  sun.position.copy(SUN_DIR).multiplyScalar(1000);
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x9db8d8, 0.35);
  fill.position.set(200, 300, -500);
  scene.add(fill);

  return { dome, sun, hemi };
}
