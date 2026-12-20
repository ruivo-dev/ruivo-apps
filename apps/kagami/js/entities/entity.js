// Entity base for the combat layer: a ground-plane body on the art grid,
// with facing, knockback, hit flash and the shared geometry helpers.

export const TAU = Math.PI * 2;

export function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Frame-rate independent easing toward a target.
export function damp(current, target, rate, dt) {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

export function angleTo(x, y) {
  return Math.atan2(y, x);
}

export function norm(x, y) {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

// True when b is inside a cone from a: reach in world px, cosHalf in [-1, 1].
export function inCone(ax, ay, adx, ady, bx, by, reach, cosHalf) {
  const dx = bx - ax;
  const dy = by - ay;
  const d2 = dx * dx + dy * dy;
  if (d2 > reach * reach) return false;
  const d = Math.sqrt(d2) || 0.0001;
  return (dx / d) * adx + (dy / d) * ady >= cosHalf;
}

export function dist2(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

// Push two bodies apart along the ground plane. aShare is how much of the
// correction the first body takes (the player is heavier than a foe).
export function separateBodies(a, b, aShare = 0.8) {
  if (a.dead || b.dead || a.noPush || b.noPush) return;
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const d = Math.hypot(dx, dy);
  const min = a.radius + b.radius;
  if (d >= min) return;
  const nx = d > 0.0001 ? dx / d : 1;
  const ny = d > 0.0001 ? dy / d : 0;
  const push = min - d;
  a.x += nx * push * aShare;
  a.y += ny * push * aShare;
  b.x -= nx * push * (1 - aShare);
  b.y -= ny * push * (1 - aShare);
}

export class Entity {
  constructor(o = {}) {
    this.x = o.x ?? 0;
    this.y = o.y ?? 0;
    this.z = o.z ?? 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.radius = o.radius ?? 8;
    this.height = o.height ?? 20;
    this.bw = o.bw ?? this.radius; // half drawn width
    this.dirX = o.dirX ?? 1;
    this.dirY = o.dirY ?? 0;
    this.hp = o.hp ?? 10;
    this.maxHp = o.hp ?? 10;
    this.dead = false;
    this.noPush = false;
    this.kbx = 0;
    this.kby = 0;
    this.hitAt = -99;
    this.textTop = o.textTop ?? this.height;
    this.state = 'idle';
    this.t = 0;
    this.rng = o.rng ?? null;
  }

  get faceSign() {
    // sprite flip: screen-x of the facing vector (iso: x - y)
    return this.dirX - this.dirY >= 0 ? 1 : -1;
  }

  faceTo(x, y) {
    const dx = x - this.x;
    const dy = y - this.y;
    const l = Math.hypot(dx, dy);
    if (l > 0.0001) {
      this.dirX = dx / l;
      this.dirY = dy / l;
    }
  }

  faceDir(x, y) {
    const l = Math.hypot(x, y);
    if (l > 0.0001) {
      this.dirX = x / l;
      this.dirY = y / l;
    }
  }

  facingDot(x, y) {
    const dx = x - this.x;
    const dy = y - this.y;
    const l = Math.hypot(dx, dy) || 1;
    return (dx / l) * this.dirX + (dy / l) * this.dirY;
  }

  applyKnockback(fromX, fromY, force) {
    const dx = this.x - fromX;
    const dy = this.y - fromY;
    const l = Math.hypot(dx, dy) || 1;
    this.kbx += (dx / l) * force;
    this.kby += (dy / l) * force;
  }

  // Impulse travel is kb / 9 with exp(-9t) decay.
  updateKnockback(dt) {
    if (Math.abs(this.kbx) < 0.5 && Math.abs(this.kby) < 0.5) {
      this.kbx = this.kby = 0;
      return;
    }
    const k = Math.exp(-9 * dt);
    this.x += this.kbx * dt;
    this.y += this.kby * dt;
    this.kbx *= k;
    this.kby *= k;
  }

  // Airborne height from a launch, landing back on the ground.
  updateAir(dt) {
    if (this.z <= 0 && this.vz <= 0) {
      this.z = 0;
      this.vz = 0;
      return false;
    }
    this.vz -= 420 * dt;
    this.z += this.vz * dt;
    if (this.z <= 0) {
      this.z = 0;
      const landed = this.vz < -40;
      this.vz = 0;
      return landed;
    }
    return false;
  }

  // Ground velocity integration with optional world collision. The world
  // contract is duck-typed: solidAt(x, y, layer) and bounds are optional.
  move(dt, world) {
    const dx = this.vx * dt;
    const dy = this.vy * dt;
    if (world && world.solidAt && !this.ignoresSolids) {
      const x0 = this.x;
      const y0 = this.y;
      if (dx) {
        if (!world.solidAt(this.x + dx, this.y, world.layer)) this.x += dx;
        else this.vx = 0;
      }
      if (dy) {
        if (!world.solidAt(this.x, this.y + dy, world.layer)) this.y += dy;
        else this.vy = 0;
      }
      // Corner-cut assistance: a blocked axis next to a free one is usually a
      // doorway frame, not a wall. Nudge sideways (at most one body radius)
      // while keeping the wanted move, so 1-tile doors swallow the body.
      if (this.cornerAssist) {
        if (dy && this.y === y0) this.cutCorner(world, 0, dy);
        else if (dx && this.x === x0) this.cutCorner(world, dx, 0);
      }
    } else {
      this.x += dx;
      this.y += dy;
    }
    if (world && world.bounds) {
      const b = world.bounds;
      this.x = clamp(this.x, b.minX, b.maxX);
      this.y = clamp(this.y, b.minY, b.maxY);
    }
  }

  // Try a small perpendicular nudge that lets the wanted move through.
  cutCorner(world, mx, my) {
    const r = this.radius;
    const nx = my !== 0 ? 1 : 0;
    const ny = mx !== 0 ? 1 : 0;
    for (const d of [0.7, -0.7, 0.4, -0.4, 0.15, -0.15]) {
      const px = this.x + nx * d * r;
      const py = this.y + ny * d * r;
      if (world.solidAt(px, py, world.layer)) continue;
      if (world.solidAt(px + mx * 2, py + my * 2, world.layer)) continue;
      this.x = px;
      this.y = py;
      return true;
    }
    return false;
  }

  // Warm hit flash: two frames on the step clock, never a mix to white.
  flashK(clock) {
    const since = (clock ?? 0) - this.hitAt;
    if (since < 0 || since >= 2.5 / 60) return 0;
    return since < 1.5 / 60 ? 0.6 : 0.28;
  }

  shadowScale() {
    const air = 1 - clamp(this.z / 40, 0, 0.5);
    return air;
  }
}
