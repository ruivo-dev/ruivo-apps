// fx.js — SKYBOUND 2.0 comic FX layer (SB-059).
// POW!/BAM! starbursts, sparks, dust, glass shards, dash afterimages,
// boss slam/charge/phase bursts, KO and win confetti, screen shake.
// World (x,z) -> screen: sx = x - camX, y = 474 + z*1.5.
// No imports, no DOM at module load; safe to import in Node for tests.

const INK = "#171310";
const WORDS = ["POW!", "BAM!", "THWACK!", "SOCK!", "WHAM!", "BIFF!", "KRAK!"];
const CONFETTI = ["#e5383b", "#ffcf1f", "#2f63c8", "#1fb5ad", "#ff8f5a", "#f7efdc"];

function groundY(z) {
  const zz = Number.isFinite(z) ? z : 50;
  return 474 + zz * 1.5;
}
function finite(v, d) { return Number.isFinite(v) ? v : d; }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// Deterministic-ish pseudo random per burst (avoids Math.random flicker
// differences between lab screenshots is unnecessary; Math.random is fine
// for particles, but keep a seeded LCG so behaviour is reproducible).
let _seed = 0x2545f491;
function rnd() {
  _seed = (Math.imul(_seed, 1103515245) + 12345) | 0;
  return ((_seed >>> 0) % 100000) / 100000;
}
function reseed(n) { _seed = (n >>> 0) || 0x2545f491; }

function starPoints(cx, cy, rOut, rIn, points, rot, out) {
  out.length = 0;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? rOut : rIn;
    const a = rot + (i * Math.PI) / points;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

export class FX {
  constructor() {
    this.reset();
  }

  reset() {
    this.popups = [];      // starburst words {wx, wy, text, kind, age, life, scale, rot, col}
    this.particles = [];   // {type, wx, wy, vx, vy, age, life, size, rot, vr, col}
    this.shards = [];      // glass triangles
    this.afterimages = []; // {wx, wz, facing, kind, age, life}
    this.rings = [];       // ground shock rings {wx, wz, age, life, maxR}
    this._shake = 0;
    this._flash = 0;
    this._flashCol = "#ffcf1f";
    this._wordIdx = 0;
    this._dashTrailT = 0;
    this._camX = 0;
    this._hero = null;
    this.reducedMotion = false;
    this._burstN = 0;
  }

  get shake() {
    return this.reducedMotion ? this._shake * 0.22 : this._shake;
  }

  _addShake(n) {
    this._shake = Math.min(18, this._shake + n);
  }

  _popup(wx, wy, text, kind, scale, col) {
    if (this.popups.length >= 24) this.popups.shift();
    this.popups.push({
      wx: finite(wx, 0), wy: finite(wy, 300), text, kind,
      age: 0, life: kind === "ko" ? 0.85 : 0.55,
      scale: scale || 1, rot: (rnd() - 0.5) * 0.34, col: col || "#ffcf1f",
    });
  }

  _burst(wx, wy, n, opts = {}) {
    const rm = this.reducedMotion;
    const count = rm ? Math.ceil(n * 0.45) : n;
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 420) return;
      const a = rnd() * Math.PI * 2;
      const sp = (opts.speed || 220) * (0.35 + rnd() * 0.85);
      this.particles.push({
        type: opts.type || "spark",
        wx, wy,
        vx: Math.cos(a) * sp + (opts.dirX || 0),
        vy: Math.sin(a) * sp - (opts.up || 0),
        age: 0,
        life: (opts.life || 0.4) * (0.6 + rnd() * 0.8),
        size: (opts.size || 5) * (0.6 + rnd() * 0.9),
        rot: rnd() * Math.PI * 2,
        vr: (rnd() - 0.5) * 14,
        col: opts.cols ? opts.cols[Math.floor(rnd() * opts.cols.length)] : "#ffcf1f",
        grav: opts.grav !== undefined ? opts.grav : 520,
      });
    }
  }

  _dust(wx, z, n, spread) {
    const wy = groundY(z);
    const count = this.reducedMotion ? Math.ceil(n * 0.5) : n;
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 420) return;
      this.particles.push({
        type: "dust", wx: wx + (rnd() - 0.5) * (spread || 30), wy: wy - rnd() * 8,
        vx: (rnd() - 0.5) * 130, vy: -20 - rnd() * 70,
        age: 0, life: 0.45 + rnd() * 0.4,
        size: 5 + rnd() * 9, rot: rnd() * 6, vr: (rnd() - 0.5) * 3,
        col: "#d9c08e", grav: -60,
      });
    }
  }

  _ring(wx, z, life, maxR) {
    this.rings.push({ wx: finite(wx, 0), wz: finite(z, 50), age: 0, life: life || 0.45, maxR: maxR || 130 });
  }

  _afterimage(wx, z, facing, kind) {
    if (this.afterimages.length > 14) this.afterimages.shift();
    this.afterimages.push({
      wx: finite(wx, 0), wz: finite(z, 50), facing: facing < 0 ? -1 : 1,
      kind: kind || "hero", age: 0, life: 0.3,
    });
  }

  handle(event, view) {
    if (!event || typeof event.type !== "string") return;
    const hero = view && view.hero ? view.hero : null;
    if (hero) this._hero = hero;
    const reduced = this.reducedMotion;
    this._burstN++;

    switch (event.type) {
      case "swing": {
        const gy = groundY(event.z);
        const fx2 = finite(event.x, 0) + (event.facing < 0 ? -52 : 52);
        for (let i = 0; i < 4; i++) {
          this.particles.push({
            type: "streak", wx: fx2, wy: gy - 76 + i * 9,
            vx: (event.facing < 0 ? -1 : 1) * (260 + i * 40), vy: (rnd() - 0.5) * 40,
            age: 0, life: 0.16, size: 16 - i * 2, rot: 0, vr: 0, col: "#f7efdc", grav: 0,
          });
        }
        break;
      }
      case "hit": {
        const gy = groundY(event.z);
        const hx = finite(event.x, 0) + (event.facing < 0 ? -1 : 1) * 16;
        const heavy = !!event.heavy || event.stage === 2;
        const bossHit = event.kind === "boss";
        let word;
        if (heavy) word = "WHAM!";
        else if (bossHit) word = "SOCK!";
        else { word = WORDS[this._wordIdx % WORDS.length]; this._wordIdx++; }
        const scale = bossHit ? 1.35 : heavy ? 1.2 : 0.95;
        this._popup(hx, gy - (heavy ? 118 : 104), word, heavy ? "heavy" : "hit", scale,
          heavy ? "#ff8f3d" : "#ffcf1f");
        this._burst(hx, gy - 84, heavy ? 14 : 9, {
          speed: heavy ? 420 : 330, size: heavy ? 7 : 5.5, life: 0.46,
          cols: ["#ffcf1f", "#ffe9a8", "#ff8f3d"], dirX: (event.facing < 0 ? -1 : 1) * 60, up: 40,
        });
        // ink speed ticks
        this._burst(hx, gy - 84, 5, { type: "tick", speed: 300, size: 7, life: 0.22, grav: 0, cols: [INK] });
        if (heavy || bossHit) { this._addShake(reduced ? 2 : bossHit ? 7 : 5); this._flash = Math.max(this._flash, 0.1); this._flashCol = "#ffcf1f"; }
        else this._addShake(reduced ? 0.5 : 1.6);
        if (event.ko) this.handle({ type: "ko", x: event.x, z: event.z, kind: event.kind }, view);
        break;
      }
      case "hurt": {
        const gy = groundY(event.z);
        const hx = finite(event.x, 0);
        this._popup(hx, gy - 112, "OUCH!", "hurt", 0.85, "#ff5d5d");
        this._burst(hx, gy - 80, 8, { speed: 200, size: 4.5, life: 0.32, cols: ["#e5383b", "#ff8f5a", "#f7efdc"] });
        this._addShake(reduced ? 1.5 : 5);
        this._flash = Math.max(this._flash, 0.12); this._flashCol = "#e5383b";
        break;
      }
      case "dash": {
        const dir = event.dir < 0 ? -1 : 1;
        // staggered ghosts behind the dash start
        for (let i = 0; i < 4; i++) {
          this._afterimage(finite(event.x, 0) - dir * i * 26, event.z, dir, "hero");
          const gh = this.afterimages[this.afterimages.length - 1];
          if (gh) gh.age = i * 0.045; // older ghosts read as further faded
        }
        this._dust(finite(event.x, 0), event.z, 7, 24);
        this._burst(finite(event.x, 0), groundY(event.z) - 34, 5, {
          type: "streak", speed: 120, size: 13, life: 0.2, grav: 0, cols: ["rgba(47,99,200,0.8)"],
          dirX: -dir * 160, up: 0,
        });
        this._dashTrailT = 0.18;
        break;
      }
      case "spawn": {
        const gy = groundY(event.z);
        this._dust(finite(event.x, 0), event.z, 6, 34);
        this._ring(finite(event.x, 0), event.z, 0.35, 80);
        this._burst(finite(event.x, 0), gy - 50, 6, { speed: 140, size: 4, life: 0.3, cols: ["#f7efdc", "#1fb5ad"], grav: 60 });
        break;
      }
      case "throw": {
        const gy = groundY(event.z);
        this._burst(finite(event.x, 0), gy - 96, 4, { type: "streak", speed: 90, size: 10, life: 0.18, grav: 0, cols: ["#f7efdc"], dirX: (event.dir < 0 ? -1 : 1) * 120 });
        break;
      }
      case "bottleHit":
      case "bottleBreak": {
        const gy = groundY(event.z);
        this._shardsAt(finite(event.x, 0), gy - 70);
        this._popup(finite(event.x, 0), gy - 118, "CLINK!", "hit", 0.72, "#bfeadf");
        this._burst(finite(event.x, 0), gy - 70, 6, { speed: 190, size: 4, life: 0.3, cols: ["#8fe3d8", "#f7efdc"], grav: 380 });
        this._dust(finite(event.x, 0), event.z, 4, 20);
        break;
      }
      case "ko": {
        const gy = groundY(event.z);
        this._popup(finite(event.x, 0), gy - 132, "KO!", "ko", 1.5, "#e5383b");
        this._burst(finite(event.x, 0), gy - 90, 22, { speed: 360, size: 6, life: 0.5, cols: ["#ffcf1f", "#e5383b", "#f7efdc", "#ff8f3d"], up: 120 });
        this._burst(finite(event.x, 0), gy - 90, 8, { type: "tick", speed: 340, size: 8, life: 0.3, grav: 0, cols: [INK] });
        this._ring(finite(event.x, 0), event.z, 0.5, 170);
        this._dust(finite(event.x, 0), event.z, 12, 60);
        this._addShake(reduced ? 2.5 : 8);
        this._flash = Math.max(this._flash, 0.18); this._flashCol = "#ffcf1f";
        break;
      }
      case "waveClear":
      case "arenaClear":
      case "go":
      case "arenaStart": {
        const hx = hero ? finite(hero.x, this._camX + 640) : this._camX + 640;
        const hz = hero ? finite(hero.z, 50) : 50;
        const gy = groundY(hz);
        this._confettiAt(hx, gy - 150, event.type === "arenaStart" ? 26 : 18);
        this._burst(hx, gy - 110, 10, { speed: 240, size: 5, life: 0.5, cols: ["#ffcf1f", "#1fb5ad", "#f7efdc"], up: 160, grav: 300 });
        if (event.type === "arenaClear" || event.type === "arenaStart") this._ring(hx, hz, 0.55, 190);
        break;
      }
      case "bossIntro": {
        const gy = groundY(event.z);
        this._dust(finite(event.x, 0), event.z, 16, 90);
        this._ring(finite(event.x, 0), event.z, 0.6, 220);
        this._burst(finite(event.x, 0), gy - 120, 16, { speed: 280, size: 6, life: 0.55, cols: ["#ffcf1f", "#8a7dff", "#f7efdc"], up: 140 });
        this._popup(finite(event.x, 0), gy - 205, "THE WARDEN!", "ko", 1.15, "#8a7dff");
        this._addShake(reduced ? 2 : 7);
        this._flash = Math.max(this._flash, 0.16); this._flashCol = "#8a7dff";
        break;
      }
      case "bossWindup": {
        const gy = groundY(event.z);
        const hx = finite(event.x, 0);
        // gathering charge sparks spiralling inward (drawn as rising embers)
        this._burst(hx, gy - 90, 12, { speed: 90, size: 4.5, life: 0.5, cols: ["#ffb02e", "#ff8f5a", "#e5383b"], up: 60, grav: -140 });
        this._popup(hx, gy - 212, "!", "hurt", 1.25, "#e5383b");
        break;
      }
      case "bossSlam": {
        const gy = groundY(event.z);
        const hx = finite(event.x, 0) + (event.facing < 0 ? -1 : 1) * 70;
        this._ring(hx, event.z, 0.5, 240);
        this._dust(hx, event.z, 22, 170);
        this._burst(hx, gy - 16, 18, { type: "debris", speed: 320, size: 7, life: 0.55, cols: ["#8a7a5f", "#6e5a44", "#cbb894"], up: 260 });
        this._burst(hx, gy - 30, 10, { speed: 260, size: 5, life: 0.4, cols: ["#ffb02e", "#ffcf1f"], up: 120 });
        this._popup(hx, gy - 96, "SLAM!", "heavy", 1.35, "#ff8f3d");
        this._addShake(reduced ? 3 : 11);
        this._flash = Math.max(this._flash, 0.14); this._flashCol = "#ffb02e";
        break;
      }
      case "bossChargeStart": {
        const dir = event.dir < 0 ? -1 : 1;
        for (let i = 0; i < 3; i++) {
          this._afterimage(finite(event.x, 0) - dir * i * 44, event.z, dir, "boss");
          const gh = this.afterimages[this.afterimages.length - 1];
          if (gh) gh.age = i * 0.05;
        }
        this._dust(finite(event.x, 0), event.z, 12, 70);
        this._burst(finite(event.x, 0), groundY(event.z) - 60, 8, {
          type: "streak", speed: 140, size: 15, life: 0.22, grav: 0, cols: ["rgba(70,72,150,0.85)"],
          dirX: -dir * 240,
        });
        break;
      }
      case "bossWallHit": {
        const gy = groundY(event.z);
        this._popup(finite(event.x, 0), gy - 150, "CRASH!", "ko", 1.3, "#ff8f3d");
        this._burst(finite(event.x, 0), gy - 100, 20, { type: "debris", speed: 380, size: 7, life: 0.6, cols: ["#8a7a5f", "#ffcf1f", "#f7efdc"], up: 160 });
        this._dust(finite(event.x, 0), event.z, 16, 90);
        this._ring(finite(event.x, 0), event.z, 0.5, 190);
        this._addShake(reduced ? 3.5 : 13);
        this._flash = Math.max(this._flash, 0.18); this._flashCol = "#ffcf1f";
        break;
      }
      case "bossPhase": {
        const gy = groundY(event.z);
        const hx = finite(event.x, 0);
        this._popup(hx, gy - 220, "RAGE!", "ko", 1.25, "#e5383b");
        this._ring(hx, event.z, 0.6, 260);
        this._burst(hx, gy - 110, 24, { speed: 200, size: 6, life: 0.65, cols: ["#e5383b", "#ff8f3d", "#8a7dff"], up: 320, grav: 120 });
        this._dust(hx, event.z, 14, 100);
        this._addShake(reduced ? 2.5 : 9);
        this._flash = Math.max(this._flash, 0.2); this._flashCol = "#e5383b";
        break;
      }
      case "bossDown": {
        const gy = groundY(event.z);
        this._popup(finite(event.x, 0), gy - 180, "KO!", "ko", 1.85, "#e5383b");
        this._burst(finite(event.x, 0), gy - 120, 34, { speed: 420, size: 7, life: 0.7, cols: ["#ffcf1f", "#e5383b", "#f7efdc", "#8a7dff"], up: 220 });
        this._confettiAt(finite(event.x, 0), gy - 160, 26);
        this._ring(finite(event.x, 0), event.z, 0.7, 300);
        this._dust(finite(event.x, 0), event.z, 18, 120);
        this._addShake(reduced ? 4 : 15);
        this._flash = Math.max(this._flash, 0.22); this._flashCol = "#ffcf1f";
        break;
      }
      case "win": {
        const hx = hero ? finite(hero.x, this._camX + 640) : this._camX + 640;
        const hz = hero ? finite(hero.z, 50) : 50;
        this._popup(hx, groundY(hz) - 200, "YOU WIN!", "ko", 1.35, "#ffcf1f");
        this._confettiRain(reduced ? 40 : 90);
        this._addShake(reduced ? 1 : 4);
        break;
      }
      case "lose": {
        const gy = groundY(event.z);
        this._popup(finite(event.x, 0), gy - 150, "DOWN!", "hurt", 1.3, "#8a7dff");
        this._burst(finite(event.x, 0), gy - 60, 18, { speed: 200, size: 6, life: 0.7, cols: [INK, "#31435c", "#4e4a57"], up: 60, grav: 300 });
        this._dust(finite(event.x, 0), event.z, 14, 80);
        this._addShake(reduced ? 2 : 7);
        this._flash = Math.max(this._flash, 0.15); this._flashCol = "#31435c";
        break;
      }
      default:
        break; // unknown events are ignored, never throw
    }
  }

  _shardsAt(wx, wy) {
    const n = this.reducedMotion ? 6 : 11;
    for (let i = 0; i < n; i++) {
      if (this.shards.length > 60) this.shards.shift();
      const a = rnd() * Math.PI * 2;
      const sp = 90 + rnd() * 240;
      this.shards.push({
        wx, wy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120,
        age: 0, life: 0.4 + rnd() * 0.35, size: 5 + rnd() * 8,
        rot: rnd() * 6, vr: (rnd() - 0.5) * 18,
      });
    }
  }

  _confettiAt(wx, wy, n) {
    const count = this.reducedMotion ? Math.ceil(n * 0.5) : n;
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 420) return;
      this.particles.push({
        type: "confetti", wx: wx + (rnd() - 0.5) * 160, wy: wy + (rnd() - 0.5) * 60,
        vx: (rnd() - 0.5) * 240, vy: -60 - rnd() * 200,
        age: 0, life: 0.9 + rnd() * 0.8, size: 5 + rnd() * 5,
        rot: rnd() * 6, vr: (rnd() - 0.5) * 12,
        col: CONFETTI[Math.floor(rnd() * CONFETTI.length)], grav: 340,
      });
    }
  }

  _confettiRain(n) {
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 420) return;
      this.particles.push({
        type: "confetti", wx: this._camX + rnd() * 1280, wy: -10 - rnd() * 90,
        vx: (rnd() - 0.5) * 70, vy: 55 + rnd() * 100,
        age: 0, life: 2.2 + rnd() * 1.4, size: 5 + rnd() * 6,
        rot: rnd() * 6, vr: (rnd() - 0.5) * 10,
        col: CONFETTI[Math.floor(rnd() * CONFETTI.length)], grav: 130,
      });
    }
  }

  update(dt, camX) {
    const step = clamp(finite(dt, 0), 0, 0.05);
    if (Number.isFinite(camX)) this._camX = camX;
    if (step <= 0) return;

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.age += step;
      if (p.age >= p.life) this.popups.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += step;
      if (p.age >= p.life) { this.particles.splice(i, 1); continue; }
      p.vy += (p.grav || 0) * step;
      if (p.type === "confetti") p.vx += Math.sin(p.age * 9 + p.rot) * 60 * step;
      if (p.type === "dust") { p.vx *= (1 - 2.2 * step); p.vy *= (1 - 1.4 * step); }
      p.wx += p.vx * step;
      p.wy += p.vy * step;
      p.rot += p.vr * step;
      // rest on the walk band floor line for debris/shards feel
      if ((p.type === "debris") && p.wy > 618) { p.wy = 618; p.vy = 0; p.vx *= 0.6; }
    }
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.age += step;
      if (s.age >= s.life) { this.shards.splice(i, 1); continue; }
      s.vy += 900 * step;
      s.wx += s.vx * step; s.wy += s.vy * step;
      s.rot += s.vr * step;
      if (s.wy > 620) { s.wy = 620; s.vy *= -0.35; s.vx *= 0.7; }
    }
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i];
      a.age += step;
      if (a.age >= a.life + 0.15) this.afterimages.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += step;
      if (r.age >= r.life) this.rings.splice(i, 1);
    }

    // continuous dash trail while the hero is dashing
    if (this._hero && this._hero.action === "dash") {
      this._dashTrailT = 0.18;
      this._trailAcc = (this._trailAcc || 0) + step;
      if (this._trailAcc > 0.035) {
        this._trailAcc = 0;
        this._afterimage(finite(this._hero.x, 0), finite(this._hero.z, 50), this._hero.facing, "hero");
        if (rnd() < 0.7) this._dust(finite(this._hero.x, 0), finite(this._hero.z, 50), 2, 16);
      }
    } else {
      this._trailAcc = 0;
    }
    if (this._dashTrailT > 0) this._dashTrailT -= step;

    // shake & flash decay
    this._shake *= Math.exp(-6.5 * step);
    if (this._shake < 0.05) this._shake = 0;
    this._flash = Math.max(0, this._flash - step);
  }

  // ---------- drawing ----------

  _ghostPath(ctx, kind) {
    // One filled silhouette path in local space: feet at (0,0), facing +x.
    // Head, leaning torso, cape, long stride legs and a punching arm all in
    // a single path so the ghost reads as a figure, not a smear.
    const s = kind === "boss" ? 1.45 : 1.0;
    ctx.scale(s, s);
    ctx.beginPath();
    // head
    ctx.moveTo(19, -104);
    ctx.arc(2, -104, 17, 0, Math.PI * 2);
    // cape triangle behind the torso
    ctx.moveTo(-14, -88);
    ctx.lineTo(-52, -42);
    ctx.lineTo(-46, -24);
    ctx.lineTo(-12, -28);
    ctx.closePath();
    // torso leaning forward into the dash
    ctx.moveTo(-16, -92);
    ctx.quadraticCurveTo(22, -100, 26, -56);
    ctx.lineTo(18, -44);
    ctx.lineTo(-10, -46);
    ctx.closePath();
    // trailing leg (back foot at -34)
    ctx.moveTo(-8, -48);
    ctx.lineTo(-34, -4);
    ctx.lineTo(-20, 0);
    ctx.lineTo(-2, -40);
    ctx.closePath();
    // lead leg driving forward-down (foot at +32)
    ctx.moveTo(8, -46);
    ctx.lineTo(32, -6);
    ctx.lineTo(20, -2);
    ctx.lineTo(0, -38);
    ctx.closePath();
    // punching front arm
    ctx.moveTo(20, -78);
    ctx.lineTo(56, -68);
    ctx.lineTo(54, -56);
    ctx.lineTo(20, -62);
    ctx.closePath();
    ctx.fill();
  }

  draw(ctx, camX, t, opts) {
    const o = opts || {};
    if (o.reducedMotion !== undefined) this.reducedMotion = !!o.reducedMotion;
    const reduced = this.reducedMotion;
    const cam = finite(camX, this._camX);
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // afterimages (behind everything)
    for (const a of this.afterimages) {
      const k = a.age / (a.life + 0.15);
      if (k >= 1) continue;
      const sx = a.wx - cam;
      if (sx < -160 || sx > 1440) continue;
      const gy = groundY(a.wz);
      ctx.save();
      ctx.translate(sx, gy);
      ctx.scale(a.facing, 1);
      // ink underlay slightly larger, then the colour ghost on top
      // (boss ghosts are big: keep them fainter so they never smear)
      ctx.globalAlpha = (1 - k) * (a.kind === "boss" ? 0.34 : 0.55);
      ctx.fillStyle = INK;
      ctx.save(); ctx.scale(1.09, 1.05); ctx.translate(2, -2);
      this._ghostPath(ctx, a.kind);
      ctx.restore();
      ctx.globalAlpha = (1 - k) * (a.kind === "boss" ? 0.42 : 0.62);
      ctx.fillStyle = a.kind === "boss" ? "#5a5ab8" : "#3f7fe0";
      this._ghostPath(ctx, a.kind);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // ground shock rings
    for (const r of this.rings) {
      const k = r.age / r.life;
      if (k >= 1) continue;
      const sx = r.wx - cam;
      if (sx < -320 || sx > 1600) continue;
      const gy = groundY(r.wz);
      const rad = (reduced ? r.maxR * 0.55 : r.maxR) * (0.25 + 0.75 * k);
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.85;
      ctx.strokeStyle = "#f7efdc";
      ctx.lineWidth = 5 * (1 - k) + 1.5;
      ctx.beginPath(); ctx.ellipse(sx, gy - 2, rad, rad * 0.13, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = "#ffb02e";
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(sx, gy - 2, rad * 0.72, rad * 0.09, 0, 0, Math.PI * 2); ctx.stroke();
      // crack ticks radiating out along the ground line
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      for (const fxr of [-0.92, -0.58, -0.28, 0.28, 0.58, 0.92]) {
        const yj = gy - 2 + Math.sin(fxr * 12.7) * 3;
        const x1 = sx + fxr * rad * (0.45 + 0.25 * k);
        const x2 = sx + fxr * rad * (0.45 + 0.45 * k);
        ctx.beginPath(); ctx.moveTo(x1, yj); ctx.lineTo(x2, yj + 2); ctx.stroke();
      }
      ctx.restore();
    }

    // dust puffs
    for (const p of this.particles) {
      if (p.type !== "dust") continue;
      const k = p.age / p.life;
      const sx = p.wx - cam;
      if (sx < -60 || sx > 1340) continue;
      const grow = 1 + k * 1.6;
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.7;
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(sx, p.wy, p.size * grow, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(96,68,34,0.4)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.globalAlpha = (1 - k) * 0.4;
      ctx.beginPath(); ctx.arc(sx + p.size * 0.8, p.wy - p.size * 0.5, p.size * grow * 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // glass shards
    for (const s of this.shards) {
      const k = s.age / s.life;
      const sx = s.wx - cam;
      if (sx < -40 || sx > 1320) continue;
      ctx.save();
      ctx.translate(sx, s.wy); ctx.rotate(s.rot);
      ctx.globalAlpha = 1 - k * 0.6;
      ctx.beginPath();
      ctx.moveTo(-s.size, s.size * 0.5);
      ctx.lineTo(s.size * 0.9, -s.size * 0.4);
      ctx.lineTo(s.size * 0.2, s.size * 0.8);
      ctx.closePath();
      ctx.fillStyle = "#57c8a8"; ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "rgba(247,239,220,0.9)";
      ctx.fillRect(-2, -2, s.size * 0.5, 2.5);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // sparks, ticks, streaks, debris, confetti
    for (const p of this.particles) {
      if (p.type === "dust") continue;
      const k = p.age / p.life;
      const sx = p.wx - cam;
      if (sx < -60 || sx > 1340) continue;
      ctx.save();
      ctx.globalAlpha = clamp(1 - k, 0, 1);
      if (p.type === "spark") {
        const ang = Math.atan2(p.vy, p.vx);
        ctx.translate(sx, p.wy); ctx.rotate(ang);
        ctx.fillStyle = p.col;
        const len = p.size * 2.6;
        ctx.beginPath();
        ctx.moveTo(0, -p.size * 0.45);
        ctx.lineTo(len, 0);
        ctx.lineTo(0, p.size * 0.45);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
      } else if (p.type === "tick") {
        const ang = Math.atan2(p.vy, p.vx);
        ctx.translate(sx, p.wy); ctx.rotate(ang);
        ctx.fillStyle = p.col;
        ctx.fillRect(0, -2, p.size * 2.2, 4);
      } else if (p.type === "streak") {
        const ang = Math.atan2(p.vy, p.vx);
        ctx.translate(sx, p.wy); ctx.rotate(ang);
        ctx.globalAlpha = clamp((1 - k) * 0.85, 0, 1);
        ctx.fillStyle = p.col;
        ctx.beginPath();
        ctx.moveTo(-p.size * 1.6, -p.size * 0.32);
        ctx.lineTo(p.size * 1.2, 0);
        ctx.lineTo(-p.size * 1.6, p.size * 0.32);
        ctx.closePath(); ctx.fill();
      } else if (p.type === "debris") {
        ctx.translate(sx, p.wy); ctx.rotate(p.rot);
        ctx.fillStyle = p.col;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      } else if (p.type === "confetti") {
        ctx.translate(sx, p.wy); ctx.rotate(p.rot);
        const squish = Math.abs(Math.sin(p.age * 7 + p.rot)) * 0.7 + 0.3;
        ctx.scale(1, squish);
        ctx.fillStyle = p.col;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        ctx.strokeStyle = "rgba(23,19,16,0.6)"; ctx.lineWidth = 1.4;
        ctx.strokeRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      }
      ctx.restore();
    }

    // starburst popups on top
    const pts = [];
    for (const p of this.popups) {
      const k = p.age / p.life;
      if (k >= 1) continue;
      const sx = p.wx - cam;
      if (sx < -260 || sx > 1540) continue;
      // pop-in: overshoot in first 12%, hold, fade/shrink at end.
      // Reduced motion: no overshoot, gentler scale.
      let sc;
      if (reduced) {
        sc = p.scale * (0.92 + 0.08 * clamp(p.age / 0.1, 0, 1));
      } else {
        const popIn = clamp(p.age / 0.09, 0, 1);
        const over = 1 + Math.sin(popIn * Math.PI) * 0.35;
        sc = p.scale * over;
      }
      const fadeTail = clamp((1 - k) / 0.22, 0, 1);
      const shrink = k > 0.75 ? 1 - (k - 0.75) * 0.9 : 1;
      sc *= shrink;
      const alpha = Math.min(1, fadeTail + 0.25);
      const big = p.kind === "ko" || p.kind === "heavy";
      const rO = (big ? 66 : 46) * sc;
      const rI = rO * 0.62;
      const wob = reduced ? 0 : Math.sin(p.age * 18) * 0.03;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(sx, p.wy);
      ctx.rotate(p.rot + wob);
      starPoints(0, 0, rO, rI, big ? 12 : 10, -Math.PI / 2, pts);
      // hard offset shadow
      ctx.beginPath();
      for (const [px, py] of pts) ctx.lineTo(px + 7 * sc, py + 8 * sc);
      ctx.closePath();
      ctx.fillStyle = INK; ctx.fill();
      ctx.beginPath();
      for (const [px, py] of pts) ctx.lineTo(px, py);
      ctx.closePath();
      ctx.fillStyle = p.col; ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = (o.highContrast ? 7 : 5) * sc;
      ctx.stroke();
      // faint inner glow (kept well inside the burst so it never reads
      // as a second outline)
      ctx.beginPath();
      for (const [px, py] of pts) ctx.lineTo(px * 0.55, py * 0.55);
      ctx.closePath();
      ctx.fillStyle = "rgba(247,239,220,0.18)"; ctx.fill();
      // word
      const fs = (p.kind === "ko" ? 38 : big ? 29 : 23) * sc;
      ctx.font = `900 ${fs}px "Arial Black", Arial, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = p.kind === "ko" ? "#f7efdc" : INK;
      if (p.kind === "ko") {
        ctx.lineWidth = 7 * sc; ctx.strokeStyle = INK;
        ctx.strokeText(p.text, 0, fs * 0.05, rO * 1.7);
      }
      ctx.fillText(p.text, 0, fs * 0.05, rO * 1.7);
      ctx.restore();
    }
    ctx.restore();
  }

  drawOverlay(ctx, t, opts) {
    const o = opts || {};
    if (o.reducedMotion !== undefined) this.reducedMotion = !!o.reducedMotion;
    const reduced = this.reducedMotion;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // hit-flash edge burst (decays quickly; kept even in reduced motion
    // but softer / static direction)
    if (this._flash > 0) {
      const a = clamp(this._flash / 0.2, 0, 1);
      ctx.globalAlpha = a * (reduced ? 0.5 : 0.8);
      ctx.strokeStyle = this._flashCol;
      ctx.lineWidth = reduced ? 5 : 7;
      const corners = [[0, 0, 1, 1], [1280, 0, -1, 1], [0, 720, 1, -1], [1280, 720, -1, -1]];
      for (const [cx, cy, dx, dy] of corners) {
        for (let i = 0; i < 3; i++) {
          const len = (60 + i * 46) * (reduced ? 0.7 : 1);
          const spread = i * 0.22;
          ctx.beginPath();
          ctx.moveTo(cx + dx * 10, cy + dy * (10 + i * 14));
          ctx.lineTo(cx + dx * len * Math.cos(spread), cy + dy * len * Math.sin(spread + 0.35));
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    // dash speed lines (screen edges), only while dashing / just after
    if (!reduced && this._dashTrailT > 0) {
      const a = clamp(this._dashTrailT / 0.18, 0, 1) * 0.5;
      ctx.globalAlpha = a;
      ctx.strokeStyle = "#f7efdc";
      ctx.lineWidth = 3;
      const tt = t || 0;
      for (let i = 0; i < 10; i++) {
        const y = 60 + i * 64 + Math.sin(tt * 20 + i * 3) * 6;
        const len = 60 + ((i * 37) % 90);
        const left = i % 2 === 0;
        const x = left ? 8 : 1272 - len;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (left ? len : -len) * 0 + (left ? len : len), y);
        if (!left) { ctx.moveTo(1272, y); ctx.lineTo(1272 - len, y); }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
}

// exported for tests / lab determinism helpers
export const _fxInternals = { reseed, WORDS };
