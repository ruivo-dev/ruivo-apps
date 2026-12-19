/**
 * weather.js - rain and storm moods for Lumen Drift (LD-068).
 *
 * A cosmetic weather layer that follows the camera: one LineSegments pool of
 * rain streaks, a slow clear -> drizzle -> rain -> storm cycle, and a `gloom`
 * value the palette uses to cool and darken the valley. The gameplay storm
 * (gusts that scatter carried lights) lives in gameplay.js and is untouched;
 * this layer only makes the air match it.
 *
 * URL: ?weather=clear|drizzle|rain|storm pins a state.
 */
const TAU = Math.PI * 2;

export function createWeather({ THREE, scene, camera, quality = "high", params = new URLSearchParams() }) {
  const count = quality === "low" ? 220 : quality === "mid" ? 340 : 460;
  const drops = [];
  for (let i = 0; i < count; i++) {
    drops.push({
      x: (Math.random() - 0.5) * 90,
      y: Math.random() * 50,
      z: (Math.random() - 0.5) * 90,
      speed: 42 + Math.random() * 26,
    });
  }
  const positions = new Float32Array(count * 2 * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({
    color: 0xa9c4d8,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const rain = new THREE.LineSegments(geo, material);
  rain.name = "weather-rain";
  rain.frustumCulled = false;
  rain.visible = false;
  scene.add(rain);

  const STATES = [
    { name: "clear", hold: 42, rain: 0, wind: 0.05, gloom: 0 },
    { name: "drizzle", hold: 18, rain: 0.45, wind: 0.3, gloom: 0.18 },
    { name: "rain", hold: 22, rain: 0.8, wind: 0.55, gloom: 0.32 },
    { name: "storm", hold: 12, rain: 1, wind: 1, gloom: 0.46 },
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

  function update(dt, time) {
    const step = Math.max(0, Number(dt) || 0);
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

    rain.visible = now.rain > 0.02;
    if (!rain.visible) return;
    material.opacity = 0.18 + now.rain * 0.4;
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    const span = 90;
    const spanY = 50;
    const gustX = Math.cos(windAngle) * now.wind * 6;
    const gustZ = Math.sin(windAngle) * now.wind * 6;
    for (let i = 0; i < drops.length; i++) {
      const drop = drops[i];
      drop.y -= (drop.speed + 22 * now.rain) * step;
      drop.x += gustX * step;
      drop.z += gustZ * step;
      const wx = (((drop.x - cx + span / 2) % span) + span) % span - span / 2 + cx;
      const wy = (((drop.y - cy + spanY / 2) % spanY) + spanY) % spanY - spanY / 2 + cy;
      const wz = (((drop.z - cz + span / 2) % span) + span) % span - span / 2 + cz;
      const o = i * 6;
      positions[o] = wx;
      positions[o + 1] = wy;
      positions[o + 2] = wz;
      positions[o + 3] = wx - gustX * 0.05;
      positions[o + 4] = wy - 2.8;
      positions[o + 5] = wz - gustZ * 0.05;
    }
    geo.attributes.position.needsUpdate = true;
    if (time !== undefined) material.opacity *= 0.92 + 0.08 * Math.sin(time * 2.3);
  }

  function stats() {
    return {
      weather: name,
      rain: Math.round(now.rain * 100) / 100,
      wind: Math.round(now.wind * 100) / 100,
      gloom: Math.round(now.gloom * 100) / 100,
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

  return {
    update,
    stats,
    setWeather,
    get gloom() { return now.gloom; },
    get wind() { return now.wind; },
    get rain() { return now.rain; },
  };
}
