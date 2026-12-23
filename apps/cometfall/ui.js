/**
 * ui.js - the DOM layer.
 *
 * The canvas draws the world; this draws the readable part: HUD, banners,
 * floating numbers, draft cards, title, meta forge, pause and game over.
 * It never owns game state - it renders what game.js hands it.
 */

import { todayKey } from "./meta.js";
import { SLOT_SYMBOLS } from "./rewards.js";
import { ACHIEVEMENTS, skinById } from "./unlocks.js";
import { drawIcon } from "./icons.js";

const SCREENS = ["title-screen", "draft-screen", "over-screen", "pause-screen", "meta-screen", "how-screen", "log-screen"];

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
  };

  const last = {};
  let draftPick = null;
  let lastFocus = null;
  let logBack = null;
  let shownScore = 0;

  function openScreen(id) {
    for (const s of SCREENS) $(s)?.classList.toggle("open", s === id);
    const screen = id ? $(id) : null;
    const covering = Boolean(screen);
    // Keep the HUD out of the tab order while a dialog is up.
    for (const el of [refs.hud, refs.sideRail, refs.bottomBar, refs.bossBar]) {
      if (el) el.inert = covering;
    }
    if (covering) {
      if (!lastFocus || lastFocus === document.body) lastFocus = document.activeElement;
      requestAnimationFrame(() => {
        const target = screen.querySelector("[data-autofocus], .card, button");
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
    for (const el of [refs.hud, refs.sideRail, refs.bottomBar]) {
      el?.classList.toggle("hidden", !visible);
    }
    if (!visible) refs.bossBar?.classList.add("hidden");
  }

  function setHUD(s) {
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
      last.jackpot = s.jackpot;
      refs.jackpotFill.style.height = `${Math.min(100, s.jackpot)}%`;
      refs.jackpot.classList.toggle("full", s.jackpot >= 100);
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
    const reels = [0, 1, 2].map((i) => $(`slot-${i}`));
    const faces = slot.reels.map((reel) => reel.symbol);
    const pool = SLOT_SYMBOLS.map((symbol) => symbol.symbol);
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    pay.textContent = "";
    cabinet.classList.remove("paid");
    cabinet.classList.add("show");
    for (const reel of reels) reel.classList.remove("locked");

    const finish = () => {
      reels.forEach((reel, i) => {
        reel.textContent = faces[i];
        reel.classList.add("locked");
      });
      pay.textContent = payText;
      cabinet.classList.add("paid");
      onPaid?.();
      slotTimer = setTimeout(() => {
        cabinet.classList.remove("show", "paid");
        onDone?.();
      }, calm ? 450 : 850);
    };

    if (calm) {
      finish();
      return;
    }

    const stops = [620, 980, 1380];
    const start = performance.now();
    const tick = () => {
      const t = performance.now() - start;
      reels.forEach((reel, i) => {
        if (t < stops[i]) reel.textContent = pool[Math.floor(Math.random() * pool.length)];
        else if (!reel.classList.contains("locked")) {
          reel.textContent = faces[i];
          reel.classList.add("locked");
        }
      });
      if (t < stops[2]) slotTimer = setTimeout(tick, 65);
      else finish();
    };
    tick();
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
    $("best-stage").textContent = save.bestStage;
    $("title-dust").textContent = save.stardust;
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
      btn.innerHTML = `
        <span class="sigil"><canvas class="sigil-art" width="16" height="16" data-icon="${card.id}"></canvas></span>
        <h3>${card.name}</h3>
        <p>${card.desc}</p>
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
    potNote.textContent = "";
    paintPot(pot?.value, (pot?.value ?? 0) > 0 && !pot?.done);
    potNote.textContent = pot?.note ?? "";
    bankBtn.onclick = () => settlePot(pot?.onBank?.());
    rideBtn.onclick = () => settlePot(pot?.onRide?.());

    $("draft-sub").textContent = "Stack it. Break the next chamber with it.";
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
    $("over-stage").textContent = stage;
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
        const cost = level >= perk.max ? Infinity : perk.cost(level);
        const node = document.createElement("button");
        node.type = "button";
        node.className = `perk ${level >= perk.max ? "maxed" : save.stardust < cost ? "cant" : ""}`;
        node.innerHTML = `
          <span class="p-icon">${perk.icon}</span>
          <span>
            <h4>${perk.name}</h4>
            <p>${perk.desc}</p>
            <span class="p-pips">${Array.from({ length: perk.max }, (_, i) => `<i class="${i < level ? "on" : ""}"></i>`).join("")}</span>
            <span class="p-cost">${level >= perk.max ? "MAX" : `${cost} chips`}</span>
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

  return {
    refs, bind, setHUD, banner, spinSlot, toast, popup, setHint, setMuted, setPlayChrome,
    showTitle, showDraft, showGameOver, showPause, showMeta, showHow, showLog, openScreen, closeScreens,
  };
}
