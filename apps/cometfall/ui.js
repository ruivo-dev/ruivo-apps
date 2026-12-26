/**
 * ui.js - the DOM layer.
 *
 * The canvas draws the world; this draws the readable part: HUD, banners,
 * floating numbers, draft cards, title, chip cage, pause and game over.
 * It never owns game state - it renders what game.js hands it.
 */

import { todayKey } from "./meta.js";
import { SLOT_SYMBOLS } from "./rewards.js";
import { STAGES_PER_WORLD, WORLDS, stageStep, worldByNumber, worldForStage } from "./worlds.js";
import { ACHIEVEMENTS, skinById } from "./unlocks.js";
import { drawIcon } from "./icons.js";

const SCREENS = ["title-screen", "draft-screen", "over-screen", "pause-screen", "meta-screen", "how-screen", "log-screen"];


// ------------------------------------------------------------ slot art
// 16x16 pixel-art slot symbols, classic machine colours on a cream reel.

const PAL = {
  ink: "#2a0c12",
  white: "#ffffff",
  cream: "#fff6dc",
  red: "#ff3545",
  redDark: "#a50f1c",
  redLight: "#ff8a93",
  green: "#31d96a",
  greenDark: "#0d7d35",
  greenLight: "#9bffb6",
  gold: "#ffb220",
  goldDark: "#b56b00",
  goldLight: "#ffe58a",
  yellow: "#ffe14a",
  yellowDark: "#c99a00",
  cyan: "#62e6ff",
  cyanDark: "#1487b0",
  cyanLight: "#c9f8ff",
  black: "#1a0a10",
};

function slotDisc(g, col, cx, cy, r) {
  g.fillStyle = col;
  for (let dy = -r; dy <= r; dy += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      if (dx * dx + dy * dy <= r * r + 0.6) g.fillRect(cx + dx, cy + dy, 1, 1);
    }
  }
}

function slotOval(g, col, cx, cy, rx, ry) {
  g.fillStyle = col;
  for (let dy = -ry; dy <= ry; dy += 1) {
    for (let dx = -rx; dx <= rx; dx += 1) {
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1.02) g.fillRect(cx + dx, cy + dy, 1, 1);
    }
  }
}

function slotPx(g, col, x, y, w = 1, h = 1) {
  g.fillStyle = col;
  g.fillRect(x, y, w, h);
}

function slotRows(g, col, rows) {
  g.fillStyle = col;
  for (const [y, x0, x1] of rows) g.fillRect(x0, y, x1 - x0 + 1, 1);
}

function slotLine(g, col, x0, y0, x1, y1, thick = 1) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  g.fillStyle = col;
  for (let i = 0; i <= steps; i += 1) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    g.fillRect(x, y, thick, thick);
  }
}

const SLOT_ART = {
  cherry(g) {
    slotLine(g, PAL.greenDark, 8, 1, 4, 6, 2);
    slotLine(g, PAL.green, 8, 1, 11, 6, 1);
    slotPx(g, PAL.green, 9, 1, 3, 2);
    slotPx(g, PAL.greenLight, 9, 1, 2, 1);
    slotDisc(g, PAL.redDark, 4, 10, 4);
    slotDisc(g, PAL.redDark, 11, 10, 4);
    slotDisc(g, PAL.red, 4, 10, 3);
    slotDisc(g, PAL.red, 11, 10, 3);
    slotPx(g, PAL.redLight, 2, 8, 2, 2);
    slotPx(g, PAL.redLight, 9, 8, 2, 2);
    slotPx(g, PAL.white, 2, 8, 1, 1);
    slotPx(g, PAL.white, 9, 8, 1, 1);
  },
  bell(g) {
    slotRows(g, PAL.goldDark, [
      [2, 7, 8], [3, 6, 9], [4, 6, 9], [5, 5, 10], [6, 5, 10], [7, 4, 11],
      [8, 4, 11], [9, 3, 12], [10, 3, 12], [11, 2, 13], [12, 1, 14], [13, 1, 14],
    ]);
    slotRows(g, PAL.gold, [
      [3, 7, 8], [4, 7, 8], [5, 6, 9], [6, 6, 9], [7, 5, 10], [8, 5, 10],
      [9, 4, 11], [10, 4, 11], [11, 3, 12], [12, 2, 13],
    ]);
    slotRows(g, PAL.goldLight, [[12, 2, 13], [5, 6, 7], [6, 6, 7], [7, 5, 6]]);
    slotPx(g, PAL.white, 6, 5, 1, 1);
    slotDisc(g, PAL.goldDark, 8, 14, 1);
    slotPx(g, PAL.gold, 8, 14, 1, 1);
  },
  lemon(g) {
    slotPx(g, PAL.greenDark, 10, 2, 3, 1);
    slotPx(g, PAL.green, 10, 2, 2, 1);
    slotPx(g, PAL.greenDark, 12, 3, 1, 2);
    slotOval(g, PAL.yellowDark, 8, 9, 6, 4);
    slotPx(g, PAL.yellowDark, 1, 8, 1, 2);
    slotPx(g, PAL.yellowDark, 14, 8, 1, 2);
    slotOval(g, PAL.yellow, 8, 9, 5, 3);
    slotPx(g, PAL.yellow, 1, 9, 2, 1);
    slotPx(g, PAL.yellow, 13, 9, 2, 1);
    slotPx(g, PAL.white, 5, 7, 2, 1);
    slotPx(g, PAL.white, 5, 8, 1, 1);
  },
  clover(g) {
    slotLine(g, PAL.greenDark, 8, 9, 8, 14, 2);
    slotPx(g, PAL.green, 8, 9, 1, 5);
    for (const [cx, cy] of [[5, 5], [11, 5], [5, 9], [11, 9]]) slotDisc(g, PAL.greenDark, cx, cy, 3);
    for (const [cx, cy] of [[5, 5], [11, 5], [5, 9], [11, 9]]) slotDisc(g, PAL.green, cx, cy, 2);
    slotPx(g, PAL.greenLight, 4, 4, 1, 1);
    slotPx(g, PAL.greenLight, 10, 4, 1, 1);
    slotPx(g, PAL.greenLight, 4, 8, 1, 1);
    slotPx(g, PAL.greenLight, 10, 8, 1, 1);
    slotPx(g, PAL.goldLight, 7, 11, 2, 2);
  },
  diamond(g) {
    slotRows(g, PAL.cyanDark, [
      [2, 5, 10], [3, 4, 11], [4, 3, 12], [5, 2, 13], [6, 3, 12], [7, 4, 11],
      [8, 5, 10], [9, 6, 9], [10, 7, 8],
    ]);
    slotRows(g, PAL.cyan, [
      [3, 5, 10], [4, 4, 11], [5, 3, 12], [6, 4, 11], [7, 5, 10], [8, 6, 9],
    ]);
    slotRows(g, PAL.cyanLight, [[3, 5, 8], [4, 4, 7], [5, 3, 5]]);
    slotPx(g, PAL.white, 5, 3, 2, 1);
    slotPx(g, PAL.white, 4, 4, 1, 1);
    slotPx(g, PAL.cyanDark, 9, 6, 2, 1);
    slotPx(g, PAL.cyanDark, 7, 7, 2, 1);
  },
  bar(g) {
    slotPx(g, PAL.gold, 0, 3, 16, 10);
    slotPx(g, PAL.goldLight, 1, 4, 14, 1);
    slotPx(g, PAL.goldDark, 1, 12, 14, 1);
    slotPx(g, PAL.black, 1, 5, 14, 7);
    const glyphs = {
      B: ["11.", "1.1", "11.", "1.1", "11."],
      A: [".1.", "1.1", "111", "1.1", "1.1"],
      R: ["11.", "1.1", "11.", "1.1", "1.1"],
    };
    const letters = ["B", "A", "R"];
    letters.forEach((letter, li) => {
      const rows = glyphs[letter];
      for (let y = 0; y < rows.length; y += 1) {
        for (let x = 0; x < 3; x += 1) {
          if (rows[y][x] === "1") slotPx(g, PAL.goldLight, 2 + li * 4 + x, 6 + y, 1, 1);
        }
      }
    });
  },
  seven(g) {
    const outer = [
      [1, 3, 12],
      [2, 2, 13], [3, 2, 13], [4, 2, 13],
      [5, 10, 13], [6, 9, 12], [7, 9, 12], [8, 8, 11],
      [9, 8, 11], [10, 7, 10], [11, 6, 9], [12, 6, 9],
      [13, 5, 8], [14, 5, 8],
    ];
    slotRows(g, PAL.gold, outer);
    const inner = [
      [2, 4, 11], [3, 3, 12], [4, 3, 12],
      [5, 11, 12], [6, 10, 11], [7, 10, 11], [8, 9, 10],
      [9, 9, 10], [10, 8, 9], [11, 7, 8], [12, 7, 8],
      [13, 6, 7],
    ];
    slotRows(g, PAL.red, inner);
    slotRows(g, PAL.redLight, [[2, 4, 6], [3, 3, 4]]);
    slotPx(g, PAL.white, 4, 2, 1, 1);
  },
};

function drawSlotArt(cv, art) {
  if (!cv) return;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, 16, 16);
  SLOT_ART[art]?.(g);
}

export function createUI() {
  const $ = (id) => document.getElementById(id);
  const refs = {
    ui: $("ui"),
    hud: $("hud"),
    score: $("score"),
    bestLive: $("best-live"),
    stage: $("stage"),
    stageName: $("stage-name"),
    wards: $("wards"),
    comboWrap: $("combo-wrap"),
    comboFill: $("combo-fill"),
    comboMult: $("combo-mult"),
    comboLabel: $("combo-label"),
    heatFill: $("heat-fill"),
    comets: $("comets"),
    jackpot: $("jackpot"),
    jackpotFill: $("jackpot-fill"),
    jackpotPct: $("jackpot-pct"),
    pot: $("pot"),
    nudges: $("nudges"),
    nudgeCount: $("nudge-count"),
    nudgeBtn: $("nudge-btn"),
    build: $("build"),
    popups: $("popups"),
    banner: $("banner"),
    toast: $("toast"),
    bossBar: $("boss-bar"),
    bossFill: $("boss-fill"),
    bossName: $("boss-name"),
    hint: $("hint"),
    muteBtn: $("mute-btn"),
    muteWaves: $("mute-waves"),
    muteSlash: $("mute-slash"),
    sideRail: document.querySelector(".side-rail"),
    bottomBar: document.querySelector(".bottom-bar"),
    anomalyChip: $("anomaly-chip"),
    hotSign: $("hot-sign"),
    hotVignette: $("hot-vignette"),
    uiRoot: $("ui"),
  };

  const last = {};
  let draftPick = null;
  let lastFocus = null;
  let logBack = null;
  let shownScore = 0;
  let hudSink = null;
  let playChrome = false;
  let screenOpen = false;

  function setHudSink(sink) {
    hudSink = sink;
    refreshHudChrome();
  }

  function refreshHudChrome() {
    hudSink?.visible?.(Boolean(playChrome && !screenOpen));
  }

  function openScreen(id) {
    for (const s of SCREENS) $(s)?.classList.toggle("open", s === id);
    const screen = id ? $(id) : null;
    const covering = Boolean(screen);
    screenOpen = covering;
    refs.ui?.classList.toggle("screen-open", covering);
    refreshHudChrome();
    // Keep the HUD out of the tab order while a dialog is up.
    for (const el of [refs.hud, refs.sideRail, refs.bottomBar, refs.bossBar]) {
      if (el) el.inert = covering;
    }
    if (covering) {
      if (!lastFocus || lastFocus === document.body) lastFocus = document.activeElement;
      requestAnimationFrame(() => {
        const target = screen.querySelector("[data-autofocus]") ?? screen.querySelector(".card, button");
        target?.focus({ preventScroll: true });
      });
    } else if (lastFocus && lastFocus.isConnected && lastFocus.offsetParent !== null) {
      lastFocus.focus({ preventScroll: true });
      lastFocus = null;
    }
  }
  function closeScreens() {
    openScreen(null);
  }

  function setPlayChrome(visible) {
    playChrome = Boolean(visible);
    refreshHudChrome();
    for (const el of [refs.hud, refs.sideRail, refs.bottomBar]) {
      el?.classList.toggle("hidden", !visible);
    }
    if (!visible) refs.bossBar?.classList.add("hidden");
  }

  function setHUD(s) {
    hudSink?.hud?.(s);
    // Casino payout meter: the number rolls up instead of jumping.
    if (s.score !== last.score) last.score = s.score;
    if (shownScore !== last.score) {
      if (last.score < shownScore) shownScore = last.score;
      else shownScore = Math.min(last.score, shownScore + Math.max(1, (last.score - shownScore) * 0.22));
      refs.score.textContent = Math.round(shownScore).toLocaleString("en-US");
    }
    if (s.stage !== last.stage) {
      last.stage = s.stage;
      refs.stage.textContent = s.stage;
    }
    if (s.stageName !== last.stageName) {
      last.stageName = s.stageName;
      refs.stageName.textContent = s.stageName;
    }
    if (s.wards !== last.wards) {
      last.wards = s.wards;
      refs.wards.textContent = s.wards;
    }
    if (s.mult !== last.mult || s.prism !== last.prism) {
      const prev = last.mult ?? 1;
      last.mult = s.mult;
      last.prism = s.prism;
      refs.comboMult.textContent = `×${Number(s.mult.toFixed(1))}${s.prism ? " ◆" : ""}`;
      refs.comboMult.style.color = s.prism ? "var(--crystal)" : "";
      refs.comboWrap.classList.toggle("bump", s.mult > 1);
      setTimeout(() => refs.comboWrap.classList.remove("bump"), 130);
      if (s.mult >= 2 && Math.floor(s.mult) > Math.floor(prev)) {
        refs.comboWrap.classList.remove("milestone");
        void refs.comboWrap.offsetWidth;
        refs.comboWrap.classList.add("milestone");
        setTimeout(() => refs.comboWrap.classList.remove("milestone"), 520);
      }
    }
    if (s.comboFill !== last.comboFill) {
      last.comboFill = s.comboFill;
      refs.comboFill.style.width = `${Math.min(100, s.comboFill * 100)}%`;
    }
    if (s.combo > 0 !== last.comboLive) {
      last.comboLive = s.combo > 0;
      refs.comboWrap.classList.toggle("live", s.combo > 0);
    }
    if (s.heat !== last.heat || (s.hot > 0) !== last.hotLive || s.tier !== last.tier) {
      last.heat = s.heat;
      last.hotLive = s.hot > 0;
      last.tier = s.tier;
      refs.heatFill.style.width = `${Math.min(100, s.heat)}%`;
      refs.comboWrap.classList.toggle("hot", s.hot > 0);
      refs.comboLabel.textContent = s.hot > 0 ? `HOT ×2 · ${Math.ceil(s.hot)}s` : s.tier || "combo";
    }
    const hotNow = s.hot > 0;
    if (hotNow !== last.hotNow) {
      last.hotNow = hotNow;
      refs.hotSign?.classList.toggle("show", hotNow);
      refs.hotVignette?.classList.toggle("show", hotNow);
      refs.uiRoot?.classList.toggle("hot", hotNow);
    }
    if (s.best !== last.best || s.bestBeat !== last.bestBeat) {
      last.best = s.best;
      last.bestBeat = s.bestBeat;
      refs.bestLive.textContent = (s.best ?? 0).toLocaleString("en-US");
      refs.bestLive.classList.toggle("beat", Boolean(s.bestBeat));
    }
    if (s.comets !== last.comets) {
      last.comets = s.comets;
      refs.comets.innerHTML = `<i class="${s.comets === 0 ? "spent" : ""}"></i><b>×${s.comets}</b>`;
    }
    if (s.jackpot !== last.jackpot) {
      const prevJackpot = last.jackpot ?? 0;
      last.jackpot = s.jackpot;
      const pct = Math.max(0, Math.min(100, Math.round(s.jackpot)));
      refs.jackpotFill.style.height = `${pct}%`;
      refs.jackpotPct.textContent = `${pct}%`;
      refs.jackpot.classList.toggle("full", s.jackpot >= 100);
      if (s.jackpot > prevJackpot) {
        refs.jackpot.classList.remove("charge");
        void refs.jackpot.offsetWidth;
        refs.jackpot.classList.add("charge");
        setTimeout(() => refs.jackpot.classList.remove("charge"), 320);
      }
    }
    if (s.pot !== last.pot) {
      last.pot = s.pot;
      refs.pot.textContent = s.pot.toLocaleString("en-US");
    }
    if (s.boss !== last.boss) {
      last.boss = s.boss;
      refs.bossBar.classList.toggle("hidden", !s.boss);
      if (s.boss) refs.bossFill.style.width = `${Math.max(0, Math.min(1, s.boss)) * 100}%`;
    }
    if (s.bossName !== last.bossName) {
      last.bossName = s.bossName;
      if (s.bossName) refs.bossName.textContent = s.bossName;
    }
    if (s.nudges !== last.nudges) {
      last.nudges = s.nudges;
      refs.nudgeCount.textContent = s.nudges;
      refs.nudges.innerHTML = "";
      for (let i = 0; i < Math.min(6, s.nudges); i += 1) refs.nudges.appendChild(document.createElement("i"));
      if (s.nudges === 0) {
        const spent = document.createElement("i");
        spent.className = "spent";
        refs.nudges.appendChild(spent);
      }
    }
    if (s.canNudge !== last.canNudge) {
      last.canNudge = s.canNudge;
      refs.nudgeBtn.disabled = !s.canNudge;
    }
    const anomaly = s.anomaly ?? "";
    if (anomaly !== last.anomaly) {
      last.anomaly = anomaly;
      refs.anomalyChip.textContent = anomaly;
      refs.anomalyChip.classList.toggle("hidden", !anomaly);
    }
    if (s.buildKey !== last.buildKey) {
      last.buildKey = s.buildKey;
      refs.build.innerHTML = "";
      for (const chip of s.build ?? []) {
        const node = document.createElement("span");
        node.className = "chip";
        node.title = `${chip.name} ×${chip.count}`;
        const art = document.createElement("canvas");
        art.width = 16;
        art.height = 16;
        drawIcon(art, chip.id);
        node.appendChild(art);
        refs.build.appendChild(node);
      }
    }
  }

  function banner(kicker, text) {
    refs.banner.innerHTML = `${kicker ? `<small>${kicker}</small>` : ""}${text}`;
    refs.banner.classList.remove("show");
    void refs.banner.offsetWidth;
    refs.banner.classList.add("show");
  }

  /** Spin the stage slot, settle on the rolled reels, pay, then hand back. */
  function spinSlot(slot, payText, onPaid, onDone) {
    clearTimeout(slotTimer);
    const cabinet = $("slot");
    const pay = $("slot-pay");
    const stamp = $("slot-stamp");
    const reels = [0, 1, 2].map((i) => $(`slot-${i}`));
    const faces = slot.reels.map((reel) => reel.art);
    const pool = SLOT_SYMBOLS.map((symbol) => symbol.art);
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    pay.textContent = "";
    stamp.textContent = "";
    cabinet.classList.remove("paid", "pull", "win", "big");
    cabinet.classList.add("show", "pull");
    for (const reel of reels) reel.classList.remove("locked");

    const finish = () => {
      reels.forEach((reel, i) => {
        drawSlotArt(reel, faces[i]);
        reel.classList.add("locked");
      });
      pay.textContent = payText;
      const win = Boolean(slot.match);
      const triple = win && slot.count === 3;
      const seven = win && slot.match.id === "jackpot";
      if (win) {
        stamp.textContent = triple ? (seven ? "7 7 7!" : "TRIPLE!") : (seven ? "LUCKY 7!" : "PAIR!");
      }
      cabinet.classList.toggle("win", win);
      cabinet.classList.toggle("big", triple || seven);
      cabinet.classList.add("paid");
      cabinet.classList.remove("pull");
      onPaid?.();
    };
    const dismiss = () => {
      cabinet.classList.remove("show", "paid", "win", "big");
      onDone?.();
    };

    if (calm) {
      finish();
      slotTimer = setTimeout(dismiss, 450);
      return;
    }

    const stops = [620, 980, 1380];
    const start = performance.now();
    const tick = () => {
      const t = performance.now() - start;
      reels.forEach((reel, i) => {
        if (t < stops[i]) drawSlotArt(reel, pool[Math.floor(Math.random() * pool.length)]);
        else if (!reel.classList.contains("locked")) {
          drawSlotArt(reel, faces[i]);
          reel.classList.add("locked");
        }
      });
      if (t < stops[2]) slotTimer = setTimeout(tick, 65);
      else {
        finish();
        slotTimer = setTimeout(dismiss, 1100);
      }
    };
    tick();
  }

  let jackpotTimer = 0;
  /** Full-screen jackpot takeover: the biggest pop in the game. */
  function jackpot(gain) {
    clearTimeout(jackpotTimer);
    const node = document.getElementById("jackpot-takeover");
    if (!node) return;
    const sub = document.getElementById("jp-sub");
    if (sub) {
      sub.textContent = Number.isFinite(gain) && gain > 0
        ? `Meter full · +${Math.round(gain).toLocaleString("en-US")} payout`
        : "Meter full · jackpot payout";
    }
    node.classList.remove("show");
    void node.offsetWidth;
    node.classList.add("show");
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    jackpotTimer = setTimeout(() => node.classList.remove("show"), calm ? 700 : 1900);
  }

  let toastTimer = 0;
  let slotTimer = 0;
  function toast(text, ms = 2200) {
    refs.toast.textContent = text;
    refs.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => refs.toast.classList.remove("show"), ms);
  }

  function popup(text, x, y, cls = "") {
    if (hudSink?.popup) {
      hudSink.popup(text, x, y, cls);
      return;
    }
    if (refs.popups.childElementCount > 24) return;
    const node = document.createElement("span");
    node.className = `popup ${cls}`;
    node.textContent = text;
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    refs.popups.appendChild(node);
    setTimeout(() => node.remove(), 950);
  }

  function setHint(text) {
    refs.hint.textContent = text;
  }

  function setMuted(muted) {
    refs.muteBtn.setAttribute("aria-pressed", String(muted));
    refs.muteWaves.classList.toggle("hidden", muted);
    refs.muteSlash.classList.toggle("hidden", !muted);
  }

  function showTitle(save) {
    $("best-score").textContent = save.bestScore.toLocaleString("en-US");
    $("best-stage").textContent = save.bestStage > 0 ? `W${worldForStage(save.bestStage).id}` : "0";
    $("title-dust").textContent = save.stardust;
    const unlocked = save.worldUnlocked ?? 1;
    const area = worldByNumber(save.world ?? 1);
    $("world-num").textContent = area.id;
    $("world-total").textContent = WORLDS.length;
    $("world-title").textContent = area.name;
    const worldBtn = $("world-btn");
    worldBtn.classList.toggle("cycle", unlocked > 1);
    $("world-change").textContent = unlocked > 1
      ? `Tap to switch · ${unlocked} of ${WORLDS.length} areas unlocked`
      : "Clear the boss to unlock the next area";
    worldBtn.title = unlocked > 1 ? "Switch starting area" : "Clear a world boss to unlock the next area";
    const daily = $("daily-btn");
    const fresh = save.daily.date === todayKey();
    const streak = save.daily.streak ?? 0;
    daily.textContent = fresh && save.daily.best
      ? `Daily spin · ${save.daily.best.toLocaleString("en-US")} ✓`
      : streak >= 2 ? `Daily spin · ${streak}-day streak` : "Daily spin";
    const skin = skinById(save.skins?.selected);
    const hex = `#${skin.color.toString(16).padStart(6, "0")}`;
    $("skin-dot").style.background = hex;
    $("skin-dot").style.color = hex;
    $("skin-name").textContent = skin.name;
    openScreen("title-screen");
    setPlayChrome(false);
  }

  function showDraft(cards, owned, onPick, reroll = null, pot = null) {
    const wrap = $("cards");
    wrap.innerHTML = "";
    cards.forEach((card, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `card ${card.rarity}`;
      const stacks = owned.get(card.id) ?? 0;
      const pips = Array.from({ length: card.max }, (_, pip) => `<i class="${pip < stacks ? "on" : ""}"></i>`).join("");
      const stackText = stacks > 0 ? `Owned ×${stacks} · picking makes ×${stacks + 1}` : `New · max ×${card.max}`;
      btn.innerHTML = `
        <span class="sigil"><canvas class="sigil-art" width="16" height="16" data-icon="${card.id}"></canvas></span>
        <span class="card-tag">${card.tag ?? card.rarity}</span>
        <h3>${card.name}</h3>
        <p>${card.desc}</p>
        <span class="card-stack">${stackText}</span>
        <span class="pips" aria-label="${stacks} of ${card.max} owned">${pips}</span>
        <span class="foil"><i></i>${card.rarity}<i></i></span>
        <span class="key">${i + 1}</span>`;
      btn.addEventListener("click", () => choose(card));
      wrap.appendChild(btn);
    });
    for (const art of wrap.querySelectorAll("canvas[data-icon]")) drawIcon(art, art.dataset.icon);
    const reel = $("reroll-btn");
    reel.disabled = !reroll?.canReroll;
    reel.textContent = reroll?.canReroll ? `Reel again · ${reroll.cost} pearl` : reroll?.used ? "Reeled" : "Reel again";
    reel.onclick = () => reroll?.onReroll?.();

    // The pot is a live bet: bank it now, or let it ride for a bigger payout.
    const potWrap = $("pot-choice");
    const potValue = $("pot-choice-value");
    const potNote = $("pot-choice-note");
    const bankBtn = $("pot-bank-btn");
    const rideBtn = $("pot-ride-btn");
    const paintPot = (value, live) => {
      potValue.textContent = Math.round(value ?? 0).toLocaleString("en-US");
      potWrap.classList.toggle("empty", !(value > 0));
      bankBtn.disabled = !live;
      rideBtn.disabled = !live;
    };
    const settlePot = (result) => {
      if (!result) return;
      paintPot(result.value, false);
      potNote.textContent = result.note;
    };
    paintPot(pot?.value, (pot?.value ?? 0) > 0 && !pot?.done);
    const potHint = (pot?.value ?? 0) > 0
      ? "Bank for score, or ride ×1.5 until the next jackpot (lost if the run ends)."
      : "No pot yet · crystals and Diamonds grow it.";
    potNote.textContent = pot?.note || potHint;
    bankBtn.onclick = () => settlePot(pot?.onBank?.());
    rideBtn.onclick = () => settlePot(pot?.onRide?.());

    $("draft-sub").textContent = "Pick one. It applies for the rest of this run and stacks with copies.";
    openScreen("draft-screen");
    draftPick = (card) => {
      draftPick = null;
      closeScreens();
      onPick(card);
    };
    const choose = (card) => draftPick?.(card);
  }

  function keydown(event) {
    if (event.key === "Escape" && logBack) {
      closeLog();
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (!draftPick) return;
    if (event.key === "r" || event.key === "R") {
      const reel = $("reroll-btn");
      if (reel && !reel.disabled) {
        reel.click();
        event.preventDefault();
      }
      return;
    }
    const index = Number(event.key) - 1;
    if (index >= 0 && index < 3) {
      const card = $("cards").children[index];
      card?.click();
      event.preventDefault();
    }
  }
  window.addEventListener("keydown", keydown);

  function showGameOver({ score, stage, combo, dust, record, daily, dailyDate }) {
    $("over-eyebrow").textContent = daily ? "Daily spin sealed" : record ? "A new personal best" : "The house takes it";
    $("over-score").textContent = score.toLocaleString("en-US");
    $("over-stage").textContent = `${worldForStage(stage).name} · ${stageStep(stage)}/${STAGES_PER_WORLD}`;
    $("over-combo").textContent = `×${Number(combo.toFixed(1))}`;
    $("over-dust").textContent = `+${dust}`;
    $("record-line").hidden = !record;
    const share = $("share-line");
    if (daily) {
      $("share-text").textContent =
        `Abyssfall Daily ${dailyDate ?? todayKey()} · ${Math.round(score).toLocaleString("en-US")} pts · stage ${stage} · ×${Number(combo.toFixed(1))}`;
      share.hidden = false;
    } else {
      share.hidden = true;
    }
    openScreen("over-screen");
  }

  async function copyShare() {
    const text = $("share-text").textContent;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast("Result copied", 1400);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
        toast("Result copied", 1400);
      } catch {
        toast("Copy failed", 1600);
      }
      area.remove();
    }
  }

  function showPause(settings) {
    $("opt-motion").checked = Boolean(settings.reduceMotion);
    $("opt-bloom").checked = settings.bloom !== false;
    $("opt-pixel").checked = settings.pixel !== false;
    openScreen("pause-screen");
  }

  function showMeta(save, handlers) {
    const wrap = $("perks");
    $("meta-dust").textContent = save.stardust;
    const render = () => {
      $("meta-dust").textContent = save.stardust;
      wrap.innerHTML = "";
      for (const perk of handlers.perks) {
        const level = save.perks[perk.id] ?? 0;
        const maxed = level >= perk.max;
        const cost = maxed ? Infinity : perk.cost(level);
        const nowText = level > 0 ? perk.summary(level) : "not bought yet";
        const nextText = maxed ? perk.summary(level) : perk.summary(level + 1);
        const node = document.createElement("button");
        node.type = "button";
        node.className = `perk ${maxed ? "maxed" : save.stardust < cost ? "cant" : ""}`;
        node.innerHTML = `
          <span class="p-icon">${perk.icon}</span>
          <span>
            <h4>${perk.name}</h4>
            <p>${perk.desc}</p>
            <span class="p-now">${maxed ? `Max: ${nextText}` : `Now: ${nowText} → Next: ${nextText}`}</span>
            <span class="p-pips">${Array.from({ length: perk.max }, (_, i) => `<i class="${i < level ? "on" : ""}"></i>`).join("")}</span>
            <span class="p-cost">${maxed ? "MAX" : `${cost} chips`}</span>
          </span>`;
        node.addEventListener("click", () => {
          if (handlers.onBuy(perk.id)) render();
        });
        wrap.appendChild(node);
      }
    };
    render();
    const achWrap = $("achievements");
    const owned = ACHIEVEMENTS.filter((a) => save.achievements?.[a.id]).length;
    $("ach-count").textContent = `${owned}/${ACHIEVEMENTS.length}`;
    achWrap.innerHTML = "";
    for (const ach of ACHIEVEMENTS) {
      const on = Boolean(save.achievements?.[ach.id]);
      const node = document.createElement("span");
      node.className = `ach ${on ? "on" : ""}`;
      node.innerHTML = `<i>${ach.icon}</i><span><b>${ach.name}</b><small>${ach.desc}</small></span>`;
      achWrap.appendChild(node);
    }
    openScreen("meta-screen");
  }

  function showHow() {
    openScreen("how-screen");
  }

  function showLog(version, entries, onBack) {
    $("log-version").textContent = `v${version}`;
    const wrap = $("log-list");
    wrap.innerHTML = "";
    for (const entry of entries) {
      const block = document.createElement("article");
      block.className = "log-entry";
      const notes = entry.notes.map((note) => `<li>${note}</li>`).join("");
      block.innerHTML = `<h3>v${entry.version}</h3><ul>${notes}</ul>`;
      wrap.appendChild(block);
    }
    logBack = onBack;
    openScreen("log-screen");
  }

  function closeLog() {
    const back = logBack;
    logBack = null;
    back?.();
  }

  function bind(handlers) {
    const on = (id, fn) => $(id)?.addEventListener("click", fn);
    on("play-btn", handlers.onPlay);
    on("daily-btn", handlers.onDaily);
    on("world-btn", handlers.onWorld);
    on("meta-btn", handlers.onMeta);
    on("over-meta-btn", handlers.onMeta);
    on("pause-meta-btn", handlers.onMeta);
    on("meta-back-btn", handlers.onMetaBack);
    on("how-btn", () => showHow());
    on("how-back-btn", handlers.onHowBack);
    on("log-btn", handlers.onLog);
    on("pause-log-btn", handlers.onLogPause);
    on("log-back-btn", closeLog);
    on("retry-btn", handlers.onRetry);
    on("home-btn", handlers.onHome);
    on("resume-btn", handlers.onResume);
    on("quit-btn", handlers.onQuit);
    on("pause-btn", handlers.onPause);
    on("mute-btn", handlers.onMute);
    on("skin-btn", handlers.onSkin);
    on("nudge-btn", handlers.onNudge);
    on("share-btn", copyShare);
    on("opt-motion", (e) => handlers.onSetting("reduceMotion", e.target.checked));
    on("opt-bloom", (e) => handlers.onSetting("bloom", e.target.checked));
    on("opt-pixel", (e) => handlers.onSetting("pixel", e.target.checked));
  }

  // Give the hidden slot cabinet a classic first hand so it never flashes blank.
  ["cherry", "bell", "seven"].forEach((art, i) => drawSlotArt($(`slot-${i}`), art));

  return {
    refs, bind, setHUD, setHudSink, banner, spinSlot, jackpot, toast, popup, setHint, setMuted, setPlayChrome,
    showTitle, showDraft, showGameOver, showPause, showMeta, showHow, showLog, openScreen, closeScreens,
  };
}
