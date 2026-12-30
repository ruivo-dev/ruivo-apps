// Legal-input gameplay bot shared by the demo recorder and the offline
// balance simulator. It only reads the public snapshot and only sends real
// inputs through window.__game.press / hold — no debug hooks, no HP refresh,
// no kill commands. Used so the demo video shows a real, unassisted run.
export function demoBotMain() {
  const g = window.__game;
  const held = { left: false, right: false, up: false, down: false };
  const setDir = (k, v) => { if (held[k] !== v) { held[k] = v; g.hold(k, v); } };
  const clearDirs = () => { for (const k of Object.keys(held)) setDir(k, false); };
  const bot = window.__bot = {
    on: false, idle: false, timer: null,
    lastLight: 0, lastDash: 0, dashAt: 0, lastCleave: 0, heavyUntil: 0, dodgeUntil: 0, dodgeX: 0, dodgeY: 0,
    lastSkill: [0, 0, 0], useHeavy: true,
  };
  window.__botClock = window.__botClock || (() => performance.now());

  // Slide an escape vector along the floor edge so the Keeper never flees
  // straight into a wall and gets cornered by the next hitbox.
  function wallSlide(px, py, ex, ey) {
    if (px < -160 && ex < 0) { ex = 0; ey = py < 320 ? 1 : -1; }
    else if (px > 800 && ex > 0) { ex = 0; ey = py < 320 ? 1 : -1; }
    if (py < 128 && ey < 0) { ey = 0; ex = px < 320 ? 1 : -1; }
    else if (py > 512 && ey > 0) { ey = 0; ex = px < 320 ? 1 : -1; }
    return [ex, ey];
  }

  // Generous "will this telegraph hurt the Keeper?" test at the player point.
  function telHits(t, px, py, pad) {
    const dx = px - t.x, dy = py - t.y;
    if (t.shape === 0) {
      const l = Math.hypot(t.ax, t.ay) || 1; const ux = t.ax / l, uy = t.ay / l;
      const along = dx * ux + dy * uy;
      if (along < -pad || along > t.a + pad) return false;
      return Math.abs(-dx * uy + dy * ux) <= t.b + pad;
    }
    if (t.shape === 1) return Math.hypot(dx, dy) <= t.a + pad;
    if (t.shape === 2) {
      const d = Math.hypot(dx, dy);
      if (d > t.a + pad) return false;
      const ang = Math.atan2(dy, dx), base = Math.atan2(t.ay, t.ax);
      let diff = Math.abs(ang - base); if (diff > Math.PI) diff = Math.PI * 2 - diff;
      return diff <= t.b + pad / Math.max(24, d);
    }
    if (t.shape === 3) { const d = Math.hypot(dx, dy); return d <= t.a + pad && d >= Math.max(0, t.b - pad); }
    return false;
  }

  // Returns a unit escape vector + how long to keep fleeing when the Keeper
  // is about to be hit, else null.
  function findDanger(s) {
    const p = s.player; let wx = 0, wy = 0, wscore = 0, any = false, ttl = 0;
    for (const t of s.telegraphs || []) {
      if (t.owner === 0 && t.style === 3) continue;
      const rem = (t.dur || 0.01) - (t.t || 0);
      // Expanding rings (kind 11) hit early at close range — flee at once.
      const expanding = t.shape === 3 && t.kind === 11;
      if (rem < -0.02 || (!expanding && rem > 0.46)) continue;
      if (!telHits(t, p.x, p.y, 15)) continue;
      const dx = p.x - t.x, dy = p.y - t.y;
      const d = Math.hypot(dx, dy) || 1;
      let ex = dx / d, ey = dy / d;
      let isLine = false;
      if (t.shape === 0) {
        isLine = true;
        const l = Math.hypot(t.ax, t.ay) || 1; const ux = t.ax / l, uy = t.ay / l;
        let px = -uy, py = ux;
        if (px * dx + py * dy < 0) { px = -px; py = -py; }
        ex = px; ey = py;
      } else if (t.shape === 3 && d < t.b) { ex = -dx / d; ey = -dy / d; }
      if (isLine) {
        // If the outward side is a wall, cross the lane instead of running
        // along it inside the wall.
        if (p.y < 128 && ey < 0) { ey = -ey; ex = -ex; }
        else if (p.y > 512 && ey > 0) { ey = -ey; ex = -ex; }
        if (p.x < -160 && ex < 0) { ex = -ex; ey = -ey; }
        else if (p.x > 800 && ex > 0) { ex = -ex; ey = -ey; }
      } else {
        const ws = wallSlide(p.x, p.y, ex, ey); ex = ws[0]; ey = ws[1];
      }
      const score = 100 - rem * 100 + (t.style === 2 ? 20 : 0);
      if (score > wscore) { wscore = score; wx = ex; wy = ey; any = true; }
      ttl = Math.max(ttl, rem * 1000 + 70);
    }
    // Projectiles: if any is on a collision course, pick the escape direction
    // that maximises clearance from every projectile over the next 0.5 s.
    if (!any) {
      const projs = (s.projectiles || []).filter((pr) => pr.team === 1 && Math.hypot(pr.x - p.x, pr.y - p.y) < 280);
      let soonest = 9;
      for (const pr of projs) {
        const rr = (pr.r || 8) + 10 + 8;
        for (let t = 0; t <= 0.5; t += 0.04) {
          const qx = pr.x + pr.vx * t, qy = pr.y + pr.vy * t;
          if (Math.hypot(qx - p.x, qy - p.y) < rr) { soonest = Math.min(soonest, t); break; }
        }
      }
      if (soonest < 0.46) {
        let bestScore = -1e9, bx = 0, by = 0;
        for (let k = 0; k < 16; k++) {
          const a = k * Math.PI / 8; const ux = Math.cos(a), uy = Math.sin(a);
          let minClear = 1e9;
          for (let t = 0.04; t <= 0.5; t += 0.04) {
            const px2 = Math.max(-230, Math.min(870, p.x + ux * 260 * t));
            const py2 = Math.max(80, Math.min(560, p.y + uy * 260 * t));
            for (const pr of projs) {
              const qx = pr.x + pr.vx * t, qy = pr.y + pr.vy * t;
              const clear = Math.hypot(qx - px2, qy - py2) - ((pr.r || 8) + 10 + 4);
              if (clear < minClear) minClear = clear;
            }
          }
          let score = Math.min(minClear, 42);
          if (p.x + ux * 80 < -180 || p.x + ux * 80 > 820 || p.y + uy * 80 < 130 || p.y + uy * 80 > 510) score -= 14;
          if (score > bestScore) { bestScore = score; bx = ux; by = uy; }
        }
        wx = bx; wy = by; any = true; ttl = Math.max(ttl, 380);
      }
    }
    for (const z of s.zones || []) {
      if (z.team !== 1) continue;
      const dx = p.x - z.x, dy = p.y - z.y; const d = Math.hypot(dx, dy);
      if (d < z.r + 10 && wscore < 40) { wscore = 40; wx = dx / (d || 1); wy = dy / (d || 1); any = true; }
    }
    if (!any) return null;
    const m = Math.hypot(wx, wy) || 1;
    return { x: wx / m, y: wy / m, ttl };
  }

  function setMoveDir(dx, dy) {
    const m = Math.hypot(dx, dy);
    if (m < 0.01) { clearDirs(); return; }
    dx /= m; dy /= m;
    const th = 0.38;
    setDir('right', dx > th); setDir('left', dx < -th);
    setDir('down', dy > th); setDir('up', dy < -th);
  }

  window.__botTick = function botTick() {
    if (!bot.on) return;
    const s = g.snap; if (!s || !s.header) return;
    const rs = s.header.runScene;
    if (rs !== 1 && rs !== 2) {
      if (!bot.idle) { bot.idle = true; clearDirs(); g.hold('heavy', false); bot.heavyUntil = 0; }
      return;
    }
    if (bot.idle) { bot.idle = false; clearDirs(); }
    const p = s.player; if (!p) return;
    const now = window.__botClock();
    if (bot.heavyUntil && now > bot.heavyUntil) { g.hold('heavy', false); bot.heavyUntil = 0; }

    // 1) Evade: when standing in an impending hitbox, pick an escape vector
    //    and keep fleeing that way until the telegraph resolves (no re-entry),
    //    dashing through the first frames when charged.
    const danger = findDanger(s);
    if (danger) {
      bot.fleeX = danger.x; bot.fleeY = danger.y;
      bot.fleeUntil = Math.max(bot.fleeUntil || 0, now + danger.ttl);
    }
    if (now < (bot.fleeUntil || 0)) {
      if (bot.heavyUntil) { g.hold('heavy', false); bot.heavyUntil = 0; }
      setMoveDir(bot.fleeX, bot.fleeY);
      if (danger && p.dashCharges > 0 && now - bot.lastDash > 420) { g.press('dash'); bot.lastDash = now; bot.dashAt = 0; }
      return;
    }

    // 2) Pick the nearest target (enemy first, else live boss).
    let tx = null, ty = null, bd = 1e9;
    for (const e of s.enemies || []) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; tx = e.x; ty = e.y; } }
    const bo = s.boss;
    if (tx == null && bo && bo.present) { tx = bo.x; ty = bo.y; bd = Math.hypot(tx - p.x, ty - p.y); }
    if (tx == null) { clearDirs(); return; }
    const dx = tx - p.x, dy = ty - p.y;

    // Boss spacing rules: never hug a boss that is about to spawn radial
    // orbs (Mirror Thief mv 2/5), and back out of the Thief's counter stance.
    if (bo && bo.present) {
      const mv = bo.moveId | 0, bs = bo.state | 0;
      if (bo.counterStance) {
        if (bd < 150) { const ws = wallSlide(p.x, p.y, -dx, -dy); setMoveDir(ws[0], ws[1]); } else clearDirs();
        if (p.castCd <= 0.03 && bd < 190) g.press('cast');
        return;
      }
      const radial = (mv === 2 || mv === 5 || mv === 4) && (bs === 1 || (bs === 2 && (bo.moveAge || 0) < 0.5));
      if (radial && bd < 110) {
        const ws = wallSlide(p.x, p.y, -dx, -dy); setMoveDir(ws[0], ws[1]);
        if (p.dashCharges > 0 && now - bot.lastDash > 500) { g.press('dash'); bot.lastDash = now; bot.dashAt = 0; }
        return;
      }
    }

    if (bd < 52) clearDirs(); else setMoveDir(dx, dy);

    const basic = window.__botPolicy === 'basic';
    // 3) Omega cleave on bosses / when Magick is banked.
    if (!basic && bot.useHeavy && bo && bo.present && bd < 98 && p.magick >= 15 && !bot.heavyUntil && now - bot.lastCleave > 3800) {
      g.hold('heavy', true); bot.heavyUntil = now + 760; bot.lastCleave = now;
      return;
    }
    // 4) Dash-strike through the target into a light follow-up.
    if (!bot.heavyUntil && bd > 58 && bd < 132 && p.dashCharges > 0 && now - bot.lastDash > 1500) {
      setMoveDir(dx, dy); g.press('dash'); bot.lastDash = now; bot.dashAt = now;
      return;
    }
    if (bot.dashAt && now - bot.dashAt > 70 && now - bot.dashAt < 200) {
      g.press('light'); bot.lastLight = now; bot.dashAt = 0;
    }
    // 5) Light chain at swing cadence.
    if (bd < 96 && !bot.heavyUntil && now - bot.lastLight > 215) { g.press('light'); bot.lastLight = now; }
    // 6) Cast on cooldown.
    if (bd < 168 && p.castCd <= 0.03) g.press('cast');
    // 7) Drafted arts whenever ready and something is close enough.
    if (!basic && bd < 215) {
      for (let i = 0; i < 3; i++) {
        if (p.skillId[i] >= 0 && p.skillCd[i] <= 0.04 && now - bot.lastSkill[i] > 650) {
          g.press('skill' + (i + 1)); bot.lastSkill[i] = now;
        }
      }
    }
  };

  window.__botStart = function botStart() {
    bot.on = true; bot.idle = false;
    if (!bot.timer) bot.timer = setInterval(() => { try { window.__botTick(); } catch (e) { /* keep demo alive */ } }, 45);
  };
  window.__botStop = function botStop() {
    bot.on = false;
    if (bot.timer) { clearInterval(bot.timer); bot.timer = null; }
    clearDirs(); g.hold('heavy', false);
  };
}
