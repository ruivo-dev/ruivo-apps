/**
 * weather.js — rain, storm sheets, splashes and sheet lightning for Lumen Drift.
 *
 * A cosmetic weather layer that follows the camera. It owns three cheap
 * draw calls plus one state:
 *   - rain streaks: one LineSegments pool, slanted by the gust
 *   - rain curtains: a camera-centred shell whose shader draws diagonal
 *     falling dashes in depth (reads as sheets of rain behind the near drops)
 *   - splashes: small expanding rings on the terrain around the camera
 *   - lightning: a deterministic double-pulse sheet flash in storm, exposed as
 *     `flash` (0..1) and `flashDir` for the sky, terrain and post passes
 * and a `gloom` value (0..1) that drives the shared atmosphere state.
 * The gameplay storm (gusts that scatter carried lights) lives in gameplay.js
 * and is untouched; this layer only makes the air match it.
 *
 * URL: ?weather=clear|drizzle|rain|storm pins a state.
 */

const h11 = (n) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

export function createWeather({ THREE, scene, camera, quality = "high", params = new URLSearchParams(), terrainHeight = null }) {
  const low = quality === "low";
  const mid = quality === "mid";
  const count = low ? 200 : mid ? 340 : 520;
  const drops = [];
  for (let i = 0; i < count; i++) {
    drops.push({
      x: (Math.random() - 0.5) * 90,
      y: Math.random() * 50,
      z: (Math.random() - 0.5) * 90,
      speed: 40 + Math.random() * 26,
      len: 2.2 + Math.random() * 2.2,
    });
  }
  const positions = new Float32Array(count * 2 * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({
    color: 0xb4d0e2,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const rain = new THREE.LineSegments(geo, material);
  rain.name = "weather-rain";
  rain.frustumCulled = false;
  rain.visible = false;
  scene.add(rain);

  // ---------- rain curtains: a camera-centred shell of falling dashes ----------
  const curtainGeo = new THREE.CylinderGeometry(24, 34, 46, 28, 1, true);
  const curtainMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRain: { value: 0 },
      uFlash: { value: 0 },
      uTint: { value: new THREE.Color(0.72, 0.82, 0.9) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uRain;
      uniform float uFlash;
      uniform vec3 uTint;
      varying vec2 vUv;
      float h11(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      void main() {
        float cols = 240.0;
        float colId = floor(vUv.x * cols);
        float rnd = h11(colId + 3.0);
        float speed = 0.9 + rnd * 0.9;
        float phase = fract(vUv.y * 2.6 + uTime * speed + rnd * 7.0);
        float dash = smoothstep(0.0, 0.03, phase) * (1.0 - smoothstep(0.09, 0.2, phase));
        float fx = fract(vUv.x * cols + (vUv.y - 0.5) * 0.55);
        float line = smoothstep(0.5, 0.3, abs(fx - 0.5));
        float sel = step(0.56, h11(colId + 17.0));
        float a = dash * line * sel * uRain;
        // fade top and bottom of the shell, fade near the horizon band
        a *= smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.42, 0.72, vUv.y));
        vec3 col = uTint + vec3(0.55, 0.68, 0.86) * uFlash * 0.6;
        gl_FragColor = vec4(col, min(a * 0.3, 0.42));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const curtain = new THREE.Mesh(curtainGeo, curtainMat);
  curtain.name = "weather-curtains";
  curtain.frustumCulled = false;
  curtain.visible = false;
  curtain.renderOrder = 2;
  scene.add(curtain);

  // ---------- splashes: small expanding rings on the ground near camera ----------
  const SPLASH_COUNT = low ? 28 : mid ? 54 : 84;
  const splashPos = new Float32Array(SPLASH_COUNT * 3);
  const splashAge = new Float32Array(SPLASH_COUNT);
  const splashes = [];
  for (let i = 0; i < SPLASH_COUNT; i++) {
    splashes.push({ age: 1, life: 0.42, x: 0, y: -999, z: 0, active: false });
    splashPos[i * 3 + 1] = -999;
  }
  const splashGeo = new THREE.BufferGeometry();
  const splashPosAttr = new THREE.BufferAttribute(splashPos, 3);
  splashPosAttr.setUsage(THREE.DynamicDrawUsage);
  const splashAgeAttr = new THREE.BufferAttribute(splashAge, 1);
  splashAgeAttr.setUsage(THREE.DynamicDrawUsage);
  splashGeo.setAttribute("position", splashPosAttr);
  splashGeo.setAttribute("aAge", splashAgeAttr);
  const splashMat = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: 1 },
      uRain: { value: 0 },
      uFlash: { value: 0 },
    },
    vertexShader: `
      attribute float aAge;
      uniform float uPixelRatio;
      varying float vAge;
      varying float vFade;
      void main() {
        vAge = aAge;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        vFade = 1.0 - smoothstep(20.0, 42.0, dist);
        gl_PointSize = (0.34 + aAge * 0.9) * uPixelRatio * (150.0 / dist);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uRain;
      uniform float uFlash;
      varying float vAge;
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float ring = smoothstep(0.5, 0.74, d) * (1.0 - smoothstep(0.78, 0.98, d));
        float core = smoothstep(0.25, 0.0, d) * (1.0 - smoothstep(0.0, 0.35, vAge)) * 0.6;
        float a = (ring + core) * (1.0 - vAge) * vFade * uRain;
        vec3 col = vec3(0.78, 0.88, 0.94) + vec3(0.4, 0.5, 0.7) * uFlash;
        gl_FragColor = vec4(col, min(a * 0.75, 0.85));
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const splashPoints = new THREE.Points(splashGeo, splashMat);
  splashPoints.name = "weather-splashes";
  splashPoints.frustumCulled = false;
  splashPoints.visible = false;
  scene.add(splashPoints);

  // ---------- state ----------
  const STATES = [
    { name: "clear", hold: 42, rain: 0, wind: 0.05, gloom: 0 },
    { name: "drizzle", hold: 18, rain: 0.42, wind: 0.3, gloom: 0.22 },
    { name: "rain", hold: 22, rain: 0.8, wind: 0.55, gloom: 0.55 },
    { name: "storm", hold: 12, rain: 1, wind: 1, gloom: 1 },
  ];
  const pinned = params.get("weather");
  const pinnedState = STATES.find((s) => s.name === pinned) || null;
  let index = 0;
  let hold = STATES[0].hold;
  let name = STATES[0].name;
  const now = { rain: STATES[0].rain, wind: STATES[0].wind, gloom: STATES[0].gloom };
  if (pinnedState) {
    index = STATES.indexOf(pinnedState);
    name = pinnedState.name;
    now.rain = pinnedState.rain;
    now.wind = pinnedState.wind;
    now.gloom = pinnedState.gloom;
  }
  let windAngle = 0.6;
  let flash = 0;
  let clock = 0;
  const flashDir = new THREE.Vector3(-0.4, 0.26, -0.88).normalize();

  function sheetFlash(t, strength) {
    if (strength <= 0.01) return 0;
    const period = 8.5;
    const k = Math.floor(t / period);
    const r = h11(k * 1.7 + 2.3);
    const t0 = k * period + 1.2 + r * 5.2;
    const dt = t - t0;
    if (dt < 0 || dt > 0.72) return 0;
    const a = Math.min(1, dt * 70) * Math.exp(-dt * 15);
    const d2 = dt - 0.17;
    const b = d2 > 0 ? Math.min(1, d2 * 80) * Math.exp(-d2 * 24) * 0.72 : 0;
    return Math.min(1, (a + b) * strength);
  }

  function update(dt, time) {
    const step = Math.max(0, Number(dt) || 0);
    const t = time === undefined ? (clock += step) : time;
    if (!pinnedState && step > 0) {
      hold -= step;
      if (hold <= 0) {
        index = (index + 1) % STATES.length;
        hold = STATES[index].hold;
        name = STATES[index].name;
      }
    }
    const target = STATES[index];
    const k = 1 - Math.exp(-0.5 * step);
    now.rain += (target.rain - now.rain) * k;
    now.wind += (target.wind - now.wind) * k;
    now.gloom += (target.gloom - now.gloom) * k;
    windAngle += step * (0.05 + now.wind * 0.2);

    // lightning only in the storm state
    const strength = Math.min(1, Math.max(0, (now.gloom - 0.68) / 0.3));
    flash = sheetFlash(t, strength);
    if (flash > 0.01) {
      const kf = Math.floor(t / 8.5);
      const a = h11(kf * 3.1 + 5.7) * Math.PI * 2;
      flashDir.set(Math.cos(a) * 0.8, 0.24 + h11(kf + 1.3) * 0.2, -0.35 - Math.abs(Math.sin(a)) * 0.6).normalize();
    }

    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;

    // ---------- streaks ----------
    rain.visible = now.rain > 0.02;
    if (rain.visible) {
      material.opacity = (0.16 + now.rain * 0.4) * (1 + flash * 0.5);
      const span = 90;
      const spanY = 50;
      const gustX = Math.cos(windAngle) * now.wind * 9;
      const gustZ = Math.sin(windAngle) * now.wind * 9;
      for (let i = 0; i < drops.length; i++) {
        const drop = drops[i];
        drop.y -= (drop.speed + 26 * now.rain) * step;
        drop.x += gustX * step;
        drop.z += gustZ * step;
        const wx = (((drop.x - cx + span / 2) % span) + span) % span - span / 2 + cx;
        const wy = (((drop.y - cy + spanY / 2) % spanY) + spanY) % spanY - spanY / 2 + cy;
        const wz = (((drop.z - cz + span / 2) % span) + span) % span - span / 2 + cz;
        const o = i * 6;
        const len = drop.len * (0.7 + now.rain * 0.6);
        positions[o] = wx;
        positions[o + 1] = wy;
        positions[o + 2] = wz;
        positions[o + 3] = wx - gustX * 0.045 * len;
        positions[o + 4] = wy - len;
        positions[o + 5] = wz - gustZ * 0.045 * len;
      }
      geo.attributes.position.needsUpdate = true;
      material.opacity *= 0.92 + 0.08 * Math.sin(t * 2.3);
    }

    // ---------- curtains ----------
    curtain.visible = now.rain > 0.04;
    if (curtain.visible) {
      curtain.position.set(cx, cy - 3.5, cz);
      curtainMat.uniforms.uTime.value = t;
      curtainMat.uniforms.uRain.value = Math.min(1, now.rain * 1.15);
      curtainMat.uniforms.uFlash.value = flash;
      curtainMat.uniforms.uTint.value.setRGB(0.62, 0.72, 0.8);
    }

    // ---------- splashes ----------
    const wantSplash = terrainHeight && now.rain > 0.08;
    splashPoints.visible = !!wantSplash;
    if (wantSplash) {
      splashMat.uniforms.uRain.value = Math.min(1, now.rain * 1.2);
      splashMat.uniforms.uFlash.value = flash;
      const spawnRate = 2 + now.rain * 10;
      for (let i = 0; i < SPLASH_COUNT; i++) {
        const s = splashes[i];
        if (s.active) {
          s.age += step / s.life;
          if (s.age >= 1) s.active = false;
        }
        if (!s.active && step > 0) {
          if (Math.random() < step * spawnRate / SPLASH_COUNT * 3.2) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 2.5 + Math.random() * 26;
            s.x = cx + Math.cos(ang) * rad;
            s.z = cz + Math.sin(ang) * rad;
            s.y = terrainHeight(s.x, s.z) + 0.08;
            s.age = 0;
            s.life = 0.36 + Math.random() * 0.2;
            s.active = true;
          }
        }
        const o = i * 3;
        if (s.active) {
          splashPos[o] = s.x;
          splashPos[o + 1] = s.y;
          splashPos[o + 2] = s.z;
          splashAge[i] = Math.min(1, s.age);
        } else {
          splashPos[o + 1] = -999;
          splashAge[i] = 1;
        }
      }
      splashPosAttr.needsUpdate = true;
      splashAgeAttr.needsUpdate = true;
    }
  }

  function stats() {
    return {
      weather: name,
      rain: Math.round(now.rain * 100) / 100,
      wind: Math.round(now.wind * 100) / 100,
      gloom: Math.round(now.gloom * 100) / 100,
      flash: Math.round(flash * 100) / 100,
    };
  }

  function setWeather(value) {
    const found = STATES.find((s) => s.name === value);
    if (!found) return false;
    index = STATES.indexOf(found);
    name = found.name;
    now.rain = found.rain;
    now.wind = found.wind;
    now.gloom = found.gloom;
    return true;
  }

  function setPixelRatio(pr) {
    splashMat.uniforms.uPixelRatio.value = pr;
  }

  return {
    update,
    stats,
    setWeather,
    setPixelRatio,
    flashDir,
    get flash() { return flash; },
    get gloom() { return now.gloom; },
    get wind() { return now.wind; },
    get rain() { return now.rain; },
  };
}
