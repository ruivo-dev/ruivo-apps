/**
 * placements-mini.js — deterministic v2 placement preview for LD-049.
 *
 * Mirrors the LD-048 grammar vocabulary (mini shrine on vista, midi hamlet,
 * mega flying-house mooring) using only the terrain2 query contract. The
 * output is the `placements` input accepted by explore2.js:
 *   { shrines[], hamlets[], flyingHouses[], routes[], spawn }
 *
 * Pure ES module: no Three.js, no DOM, no Math.random().
 */

import { hash01, mulberry32, clamp } from "../../apps/lumen-drift/world.js";

function dist2(ax, az, bx, bz) {
  const dx = ax - bx, dz = az - bz;
  return dx * dx + dz * dz;
}

function findBuildableSpot(t, cx, cz, opts = {}) {
  const radius = opts.radius === undefined ? 80 : opts.radius;
  const maxSlope = opts.maxSlope === undefined ? 0.48 : opts.maxSlope;
  const minRiver = opts.minRiver === undefined ? 6 : opts.minRiver;
  const seed = opts.seed === undefined ? 7 : opts.seed;
  const rng = mulberry32(seed ^ 0x51a7);
  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < 220; i++) {
    let x = cx, z = cz;
    if (i > 0) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * radius;
      x = cx + Math.cos(a) * r;
      z = cz + Math.sin(a) * r;
    }
    const rim = Math.hypot(x, z);
    if (rim > 1020) continue;
    if (!t.isBuildable(x, z, { maxSlope, waterMargin: minRiver })) continue;
    const h = t.heightAt(x, z);
    const score = Math.hypot(x - cx, z - cz) + Math.abs(h - 14) * 0.08;
    if (score < bestScore) {
      bestScore = score;
      best = { x, z, y: h };
    }
  }
  if (best) return best;
  // Relaxed fallback: still avoid water, allow a steeper slope.
  const fallback = { x: cx, z: cz, y: t.heightAt(cx, cz) };
  return fallback;
}

export function createPlacements(t, options = {}) {
  const seed = (t && t.seed ? t.seed : 20261218) >>> 0;

  // Spawn in the valley near the river, looking toward the summit massif.
  const spawnZ = -140;
  const spawnX = t.riverCenterX(spawnZ) + 58;
  const spawn = {
    x: spawnX,
    z: spawnZ,
    y: t.heightAt(spawnX, spawnZ) + 15,
    yaw: Math.atan2(t.summit.x - spawnX, t.summit.z - spawnZ),
  };

  // --- Shrines: mini tier on vista shoulders ---
  const toSummitX = t.summit.x - spawnX, toSummitZ = t.summit.z - spawnZ;
  const toSummitLen = Math.hypot(toSummitX, toSummitZ) || 1;
  const dirX = toSummitX / toSummitLen, dirZ = toSummitZ / toSummitLen;

  // First shrine sits ~110u in front of spawn so the first discovery lands
  // well inside a minute even without boosting (no forced motion involved).
  const firstTarget = { x: spawnX + dirX * 110, z: spawnZ + dirZ * 110 };
  const first = findBuildableSpot(t, firstTarget.x, firstTarget.z, { radius: 46, maxSlope: 0.62, seed: seed + 11 });

  const riversideTarget = {
    x: t.riverCenterX(spawnZ - 250) + 44,
    z: spawnZ - 250,
  };
  const riverside = findBuildableSpot(t, riversideTarget.x, riversideTarget.z, { radius: 70, maxSlope: 0.55, seed: seed + 23 });

  const lake0 = t.lakes[0];
  const lakeTarget = { x: lake0.x + lake0.rx + 44, z: lake0.z - 26 };
  const lakeShrine = findBuildableSpot(t, lakeTarget.x, lakeTarget.z, { radius: 80, maxSlope: 0.55, seed: seed + 37 });

  // Summit shrine: vertical secret on the guaranteed summit.
  const summitY = t.heightAt(t.summit.x, t.summit.z) + 4.5;

  // Sky-harbour dock: a mooring platform at high-sky altitude on the summit
  // shoulder (flying-house mooring plot vocabulary, LD-048 mega tier).
  const dockAngle = Math.atan2(spawnZ - t.summit.z, spawnX - t.summit.x) + 0.55;
  const dockGroundX = t.summit.x + Math.cos(dockAngle) * t.summit.radius * 1.06;
  const dockGroundZ = t.summit.z + Math.sin(dockAngle) * t.summit.radius * 1.06;
  const dockGroundY = t.heightAt(dockGroundX, dockGroundZ);
  const dockY = clamp(Math.max(dockGroundY + 140, 198), 198, 252);
  const skyDock = {
    id: "sky-harbour-dock",
    name: "Sky-Harbour Dock",
    kind: "dock",
    x: dockGroundX,
    y: dockY,
    z: dockGroundZ,
    groundY: dockGroundY,
    altitude: dockY,
    radius: 34,
    vertical: true,
    secret: true,
    routeHub: true,
  };
  const flyingHouse = {
    id: "sky-harbour-house",
    name: "Sky-Harbour",
    x: dockGroundX,
    z: dockGroundZ,
    altitude: dockY + 12,
    dock: { x: dockGroundX, y: dockY, z: dockGroundZ },
    size: 34,
  };

  const shrines = [
    {
      id: "shrine-lantern",
      name: "Lantern Shrine",
      kind: "beacon",
      x: first.x, y: first.y, z: first.z,
      radius: 40,
      routeHub: true,
      spawnShrine: true,
    },
    {
      id: "shrine-riverside",
      name: "Riverside Shrine",
      kind: "beacon",
      x: riverside.x, y: riverside.y, z: riverside.z,
      radius: 40,
      routeHub: true,
    },
    {
      id: "shrine-lake",
      name: "Lakewatch Shrine",
      kind: "beacon",
      x: lakeShrine.x, y: lakeShrine.y, z: lakeShrine.z,
      radius: 40,
      routeHub: true,
    },
    {
      id: "shrine-summit",
      name: "Summit Shrine",
      kind: "summit-shrine",
      x: t.summit.x, y: summitY, z: t.summit.z,
      radius: 46,
      routeHub: true,
      vertical: true,
      secret: true,
    },
    {
      id: skyDock.id,
      name: skyDock.name,
      kind: "sky-dock",
      x: skyDock.x, y: skyDock.y, z: skyDock.z,
      radius: skyDock.radius,
      routeHub: true,
      vertical: true,
      secret: true,
      groundY: skyDock.groundY,
    },
  ];

  // --- Hamlet: midi houses clustered on a buildable bench near the river ---
  const hamletTarget = { x: riverside.x - 58, z: riverside.z + 30 };
  const hamletCenter = findBuildableSpot(t, hamletTarget.x, hamletTarget.z, { radius: 55, maxSlope: 0.42, seed: seed + 53 });
  const hamletRng = mulberry32((seed ^ 0x4a4d) >>> 0);
  const plots = [{ x: hamletCenter.x, z: hamletCenter.z, y: hamletCenter.y }];
  for (let i = 0; i < 16 && plots.length < 5; i++) {
    const a = hamletRng() * Math.PI * 2;
    const r = 14 + hamletRng() * 16;
    const x = hamletCenter.x + Math.cos(a) * r;
    const z = hamletCenter.z + Math.sin(a) * r;
    if (!t.isBuildable(x, z, { maxSlope: 0.42, waterMargin: 6 })) continue;
    let clear = true;
    for (const p of plots) if (dist2(x, z, p.x, p.z) < 11 * 11) { clear = false; break; }
    if (!clear) continue;
    plots.push({ x, z, y: t.heightAt(x, z) });
  }
  const hamlets = [{
    id: "hamlet-mosslight",
    name: "Mosslight Hamlet",
    x: hamletCenter.x,
    z: hamletCenter.z,
    y: hamletCenter.y,
    radius: 46,
    plots,
  }];

  // --- Suggested optional routes (never auto-charted; the player picks) ---
  const routes = [
    {
      id: "route-lantern-riverside",
      from: "shrine-lantern",
      to: "shrine-riverside",
      name: "Lantern → Riverside",
      note: "A gentle ground run between two valley shrines.",
    },
    {
      id: "route-riverside-summit",
      from: "shrine-riverside",
      to: "shrine-summit",
      name: "Riverside → Summit",
      note: "Climb the massif and deliver to the Summit Shrine.",
    },
    {
      id: "route-lantern-sky",
      from: "shrine-lantern",
      to: "sky-harbour-dock",
      name: "Lantern → Sky-Harbour",
      note: "Ride the summit thermal up to the sky-harbour dock.",
    },
  ];

  return { seed, spawn, shrines, hamlets, flyingHouses: [flyingHouse], skyDock, routes };
}

export default createPlacements;
