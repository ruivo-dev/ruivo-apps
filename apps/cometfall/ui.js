/**
 * ui.js - the DOM layer.
 *
 * The canvas draws the world; this draws the readable part: HUD, banners,
 * floating numbers, draft cards, title, chip cage, pause and game over.
 * It never owns game state - it renders what game.js hands it.
 */

import { todayKey, dailyRuleFor } from "./meta.js";
import { SLOT_SYMBOLS } from "./rewards.js";
import { STAGES_PER_WORLD, WORLDS, stageStep, worldByNumber, worldForStage, headStartPicks } from "./worlds.js";
import { VERSION } from "./version.js";
import { ACHIEVEMENTS, SKINS, skinById } from "./unlocks.js";
import { drawIcon } from "./icons.js";
import { drawSlotArt } from "./slotart.js";

const SCREENS = ["title-screen", "draft-screen", "over-screen", "pause-screen", "meta-screen", "how-screen", "log-screen", "build-screen", "world-screen", "settings-screen"];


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
    comets: $("comets"),
    jackpot: $("jackpot"),
    jackpotFill: $("jackpot-fill"),
    jackpotPct: $("jackpot-pct"),
    nudges: $("nudges"),
    nudgeCount: $("nudge-count"),
    nudgeBtn: $("nudge-btn"),
    build: $("build"),
    wagerBtn: $("wager-btn"),
    mabBtn: $("mab-btn"),
    mabCount: $("mab-count"),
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
  let currentBuild = [];
  let lastSr = 0;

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
    const sr = $("sr-status");
    if (sr && Date.now() - lastSr > 900) {
      lastSr = Date.now();
      sr.textContent = `Score ${Math.round(s.score).toLocaleString("en-US")} · pearls ${s.comets} · wards ${s.wards} · jackpot ${Math.round(s.jackpot)}% · multiplier ×${Number((s.mult ?? 1).toFixed(1))} · next drop ${s.dropCount ?? 1} pearl${(s.dropCount ?? 1) === 1 ? "" : "s"}${s.bossName ? ` · boss ${s.bossName}` : ""}`;
    }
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
    if (Boolean(s.fever) !== last.fever || s.tier !== last.tier) {
      const fever = Boolean(s.fever);
      last.fever = fever;
      last.tier = s.tier;
      refs.comboWrap.classList.toggle("hot", fever);
      refs.comboLabel.textContent = fever ? `HOT · ${s.tier || "combo"}` : s.tier || "combo";
      refs.hotSign?.classList.toggle("show", fever);
      refs.hotVignette?.classList.toggle("show", fever);
      refs.uiRoot?.classList.toggle("hot", fever);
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
      currentBuild = s.build ?? [];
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
    const wState = s.wagerState ?? "";
    if (wState !== last.wagerState || s.wagerOffer !== last.wagerOffer || s.wagerCan !== last.wagerCan) {
      last.wagerState = wState;
      last.wagerOffer = s.wagerOffer ?? "";
      last.wagerCan = s.wagerCan;
      const btn = refs.wagerBtn;
      if (btn) {
        btn.classList.toggle("offer", wState === "offer");
        btn.classList.toggle("accepted", wState === "accepted");
        btn.classList.toggle("done", wState === "done");
        btn.textContent = wState === "accepted" ? "PIP!" : "PIP";
        btn.disabled = !s.wagerCan || !(wState === "offer" || wState === "accepted");
        btn.title = s.wagerOffer || "Pip has no call this table";
        btn.setAttribute("aria-label", s.wagerOffer ? `Pip's wager: ${s.wagerOffer}` : "Pip's wager");
      }
    }
    if (s.mab !== last.mab || s.canMab !== last.canMab) {
      last.mab = s.mab;
      last.canMab = s.canMab;
      if (refs.mabCount) refs.mabCount.textContent = String(s.mab ?? 0);
      if (refs.mabBtn) {
        refs.mabBtn.disabled = !s.canMab;
        refs.mabBtn.classList.toggle("ready", Boolean(s.canMab));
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
    pay.textContent = "PAIR ×1 · TRIPLE ×3";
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

  function dateKeyOffset(base, offset) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function setTutorial(text) {
    const el = $("tutorial");
    if (!el) return;
    el.textContent = text ?? "";
    el.classList.toggle("hidden", !text);
  }

  function showTitle(save) {
    setTutorial("");
    const unlocked = save.worldUnlocked ?? 1;
    const area = worldByNumber(save.world ?? 1);
    $("world-num").textContent = area.id;
    $("world-total").textContent = WORLDS.length;
    $("world-title").textContent = area.name;
    const worldBtn = $("world-btn");
    worldBtn.classList.toggle("cycle", unlocked > 1);
    worldBtn.title = unlocked > 1
      ? `Choose starting area (${unlocked} of ${WORLDS.length} unlocked)`
      : "Clear a world boss to unlock the next area";
    const logBtn = $("log-btn");
    if (logBtn) logBtn.textContent = `v${VERSION}`;
    const daily = $("daily-btn");
    const fresh = save.daily.date === todayKey();
    const streak = save.daily.streak ?? 0;
    const rule = dailyRuleFor(todayKey());
    daily.textContent = fresh && save.daily.best
      ? `Daily spin · ${save.daily.best.toLocaleString("en-US")} ✓`
      : streak >= 2 ? `Daily spin · ${streak}-day streak` : "Daily spin";
    daily.title = `Today's Daily rule: ${rule.name} — ${rule.desc}`;
    const history = Array.isArray(save.daily.history) ? save.daily.history : [];
    const byDate = new Map(history.map((e) => [e.date, e.score]));
    const now = new Date();
    const today = todayKey();
    const weekEl = $("daily-week");
    if (weekEl) {
      weekEl.innerHTML = "";
      for (let i = 6; i >= 0; i -= 1) {
        const key = dateKeyOffset(now, -i);
        const score = byDate.get(key);
        const dot = document.createElement("span");
        dot.className = `daily-dot${score != null ? " done" : ""}${key === today ? " today" : ""}`;
        dot.title = score != null ? `${key} · ${score.toLocaleString("en-US")}` : `${key} · not played`;
        dot.setAttribute("aria-label", dot.title);
        dot.textContent = key === today ? "TODAY" : "·";
        weekEl.appendChild(dot);
      }
    }
    const noteEl = $("daily-note");
    if (noteEl) {
      const todayScore = byDate.get(today) ?? (save.daily.date === today ? save.daily.best : 0);
      const yScore = byDate.get(dateKeyOffset(now, -1));
      const topDaily = history.reduce((m, e) => Math.max(m, e.score), 0);
      const bits = [`${rule.name}: ${rule.desc}`];
      if (todayScore) bits.push(`today ${todayScore.toLocaleString("en-US")}`);
      else if (yScore) bits.push(`beat yest ${yScore.toLocaleString("en-US")}`);
      if (streak) bits.push(`${streak}-day streak`);
      if (topDaily) bits.push(`top ${topDaily.toLocaleString("en-US")}`);
      noteEl.textContent = bits.join(" · ");
    }
    const skin = skinById(save.skins?.selected);
    const hex = `#${skin.color.toString(16).padStart(6, "0")}`;
    $("skin-dot").style.background = hex;
    $("skin-dot").style.color = hex;
    const skinName = $("skin-name");
    if (skinName) skinName.textContent = skin.name;
    openScreen("title-screen");
    setPlayChrome(false);
  }

  function rarityMark(rarity) {
    return rarity === "epic" ? "★" : rarity === "rare" ? "◆" : "●";
  }

  function showDraft(cards, owned, onPick, reroll = null) {
    const wrap = $("cards");
    wrap.innerHTML = "";
    cards.forEach((card, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `card ${card.rarity}`;
      btn.title = card.desc;
      btn.setAttribute("aria-label", `${card.name}, ${card.rarity}, ${card.desc}`);
      const stacks = owned.get(card.id) ?? 0;
      const pips = Array.from({ length: card.max }, (_, pip) => `<i class="${pip < stacks ? "on" : ""}"></i>`).join("");
      btn.innerHTML = `
        <span class="sigil"><canvas class="sigil-art" width="16" height="16" data-icon="${card.id}"></canvas></span>
        <span class="card-main">
          <span class="card-top">
            <span class="card-tag">${card.tag}</span>
            <span class="rarity-tag r-${card.rarity}">${rarityMark(card.rarity)} ${card.rarity}</span>
          </span>
          <h3>${card.name}</h3>
          <p>${card.desc}</p>
          <span class="card-meta">
            <span class="pips" aria-label="${stacks} of ${card.max} owned">${pips}</span>
          </span>
        </span>
        <span class="key">${i + 1}</span>`;
      btn.addEventListener("click", () => choose(card));
      wrap.appendChild(btn);
    });
    for (const art of wrap.querySelectorAll("canvas[data-icon]")) drawIcon(art, art.dataset.icon);
    const reel = $("reroll-btn");
    reel.disabled = !reroll?.canReroll;
    reel.textContent = reroll?.canReroll ? `Reel again · ${reroll.cost} pearl · new hand` : reroll?.used ? "Reeled" : "Reel again";
    reel.setAttribute("aria-label", "Reroll for one pearl: fresh cards, no repeats, better rarity odds");
    reel.onclick = () => reroll?.onReroll?.();
    const skip = $("skip-btn");
    if (skip) skip.onclick = () => reroll?.onSkip?.();

    openScreen("draft-screen");
    draftPick = (card) => {
      draftPick = null;
      closeScreens();
      onPick(card);
    };
    const choose = (card) => draftPick?.(card);
  }

  function currentScreen() {
    return SCREENS.map((id) => $(id)).find((el) => el?.classList.contains("open")) ?? null;
  }

  function trapTab(event) {
    const open = currentScreen();
    if (!open) return;
    const items = [...open.querySelectorAll('button:not(:disabled), input:not(:disabled), [href], select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.offsetParent !== null);
    if (!items.length) { event.preventDefault(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    if (!open.contains(document.activeElement)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function keydown(event) {
    if (event.key === "Escape" && screenOpen) {
      const open = currentScreen();
      const id = open?.id;
      let handled = false;
      if (id === "log-screen") { closeLog(); handled = true; }
      else if (id === "build-screen") { closeScreens(); handled = true; }
      else if (id === "how-screen") { $("how-back-btn")?.click(); handled = true; }
      else if (id === "meta-screen") { $("meta-back-btn")?.click(); handled = true; }
      else if (id === "world-screen") { $("world-back-btn")?.click(); handled = true; }
      else if (id === "settings-screen") { $("settings-back-btn")?.click(); handled = true; }
      else if (id === "over-screen") { $("home-btn")?.click(); handled = true; }
      if (handled) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
    }
    if (event.key === "Tab" && screenOpen) trapTab(event);
    if (!draftPick) return;
    if (event.key === "r" || event.key === "R") {
      const reel = $("reroll-btn");
      if (reel && !reel.disabled) {
        reel.click();
        event.preventDefault();
      }
      return;
    }
    if (event.key === "s" || event.key === "S") {
      $("skip-btn")?.click();
      event.preventDefault();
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

  function showGameOver({ score, stage, combo, dust, record, daily, dailyDate, dailyRule }) {
    $("over-eyebrow").textContent = daily ? "Daily spin sealed" : "Run complete";
    $("over-score").textContent = score.toLocaleString("en-US");
    $("over-stage").textContent = `W${worldForStage(stage).id} · ${stageStep(stage)}/${STAGES_PER_WORLD}`;
    $("over-combo").textContent = `×${Number(combo.toFixed(1))}`;
    $("over-dust").textContent = `+${dust}`;
    $("record-line").hidden = !record;
    const share = $("share-line");
    if (daily) {
      $("share-text").textContent =
        `Abyssfall Daily ${dailyDate ?? todayKey()} · ${Math.round(score).toLocaleString("en-US")} pts · stage ${stage} · ×${Number(combo.toFixed(1))}${dailyRule ? ` · ${dailyRule}` : ""}`;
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

  function showPause() {
    openScreen("pause-screen");
  }

  function showSettings(settings, { onBack } = {}) {
    $("set-motion").checked = Boolean(settings.reduceMotion);
    $("set-bloom").checked = settings.bloom !== false;
    $("set-pixel").checked = settings.pixel !== false;
    $("set-shake").checked = settings.shake !== false;
    $("set-trajectory").checked = Boolean(settings.trajectory);
    $("set-all-popups").checked = Boolean(settings.allPopups);
    const music = Math.round((settings.musicVolume ?? 0.7) * 100);
    const sfx = Math.round((settings.sfxVolume ?? 0.8) * 100);
    $("set-music").value = String(music);
    $("set-music-val").textContent = String(music);
    $("set-sfx").value = String(sfx);
    $("set-sfx-val").textContent = String(sfx);
    $("settings-back-btn").onclick = () => onBack?.();
    openScreen("settings-screen");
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
        const nowText = level > 0 ? perk.summary(level) : "";
        const nextText = maxed ? `Max: ${perk.summary(level)}` : `${nowText ? `${nowText} → ` : ""}${perk.summary(level + 1)}`;
        const node = document.createElement("button");
        node.type = "button";
        node.className = `perk ${maxed ? "maxed" : save.stardust < cost ? "cant" : ""}`;
        node.title = perk.desc;
        node.setAttribute("aria-label", `${perk.name}: ${perk.desc}. ${nextText}. ${maxed ? "Maxed" : `${cost} chips`}`);
        node.innerHTML = `
          <span class="p-icon">${perk.icon}</span>
          <span class="p-main">
            <span class="p-head">
              <b>${perk.name}</b>
              <span class="p-pips">${Array.from({ length: perk.max }, (_, i) => `<i class="${i < level ? "on" : ""}"></i>`).join("")}</span>
            </span>
            <span class="p-now">${nextText}</span>
          </span>
          <span class="p-cost">${maxed ? "MAX" : `${cost} chips`}</span>`;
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
      const skin = SKINS.find((s) => s.unlock === ach.id);
      const hex = skin ? `#${skin.color.toString(16).padStart(6, "0")}` : "";
      const node = document.createElement("span");
      node.className = `ach ${on ? "on" : ""}`;
      node.setAttribute("aria-label", `${ach.name}: ${ach.desc}${skin ? ` Unlocks the ${skin.name} skin.` : ""}`);
      node.innerHTML = `
        <span class="ach-icon">${ach.icon}</span>
        <span class="ach-main">
          <span class="ach-head"><b>${ach.name}</b><em>${on ? "Unlocked" : "Locked"}</em></span>
          <span class="ach-desc">${ach.desc}</span>
          ${skin ? `<span class="ach-skin"><i style="background:${hex}"></i>${skin.name} skin</span>` : ""}
        </span>`;
      achWrap.appendChild(node);
    }
    const rulesBtn = $("rules-btn");
    const rulesDesc = $("rules-desc");
    const renderRules = () => {
      const unlocked = Math.min(3, save.houseUnlocked ?? 0);
      const cur = save.houseRules ?? 0;
      if (rulesBtn) {
        rulesBtn.disabled = unlocked <= 0;
        rulesBtn.textContent = unlocked <= 0 ? "House Rules · locked" : `House Rules · ${cur ? ["", "I", "II", "III"][cur] : "Off"}`;
      }
      if (rulesDesc) {
        rulesDesc.textContent = unlocked <= 0
          ? "Clear the World 6 boss to unlock harder tables (+25% chips per tier)."
          : cur > 0
            ? `Tier ${["", "I", "II", "III"][cur]} active: wards and bosses +${cur} HP · chips +${cur * 25}%.`
            : `Unlocked up to ${["", "I", "II", "III"][unlocked]}. Tap to cycle · each tier adds difficulty for +25% chips.`;
      }
    };
    renderRules();
    if (rulesBtn) {
      rulesBtn.onclick = () => {
        handlers.onHouseRules?.();
        renderRules();
      };
    }
    openScreen("meta-screen");
  }

  function showWorlds(save, handlers = {}) {
    const wrap = $("world-list");
    wrap.innerHTML = "";
    const unlockedMax = save.worldUnlocked ?? 1;
    for (const world of WORLDS) {
      const unlocked = world.id <= unlockedMax;
      const active = world.id === (save.world ?? 1);
      const picks = headStartPicks(world.id);
      const row = document.createElement("button");
      row.type = "button";
      row.className = `world-row${active ? " active" : ""}${unlocked ? "" : " locked"}`;
      row.disabled = !unlocked;
      row.innerHTML = `
        <span class="world-id">W${world.id}</span>
        <span class="world-main">
          <b>${world.name}</b>
          <span class="world-blurb">${unlocked ? world.blurb : `Locked · clear the World ${world.id - 1} boss`}</span>
        </span>
        <span class="world-meta">${active ? "ACTIVE" : unlocked ? (picks ? `+${picks} boost` : "START") : "LOCKED"}</span>`;
      if (unlocked) row.addEventListener("click", () => handlers.onPick?.(world.id));
      wrap.appendChild(row);
    }
    const back = $("world-back-btn");
    if (back) back.onclick = () => handlers.onBack?.();
    openScreen("world-screen");
  }

  function showHow() {
    openScreen("how-screen");
  }

  function showBuild() {
    const wrap = $("build-list");
    wrap.innerHTML = "";
    if (!currentBuild.length) {
      wrap.innerHTML = `<p class="build-empty">No power-ups yet. Pick one after every table.</p>`;
    }
    for (const item of currentBuild) {
      const row = document.createElement("div");
      row.className = `build-item ${item.rarity ?? "common"}`;
      const pips = Array.from({ length: item.max ?? 1 }, (_, i) => `<i class="${i < item.count ? "on" : ""}"></i>`).join("");
      row.innerHTML = `
        <span class="build-ico"><canvas width="16" height="16" data-icon="${item.id}"></canvas></span>
        <span class="build-main">
          <span class="build-head">
            <b>${item.name}</b>
            <span class="rarity-tag r-${item.rarity ?? "common"}">${rarityMark(item.rarity ?? "common")} ${item.rarity ?? "common"}</span>
          </span>
          <span class="build-desc">${item.desc ?? ""}</span>
        </span>
        <span class="build-count">${item.count}/${item.max ?? 1}<span class="pips">${pips}</span></span>`;
      wrap.appendChild(row);
    }
    for (const art of wrap.querySelectorAll("canvas[data-icon]")) drawIcon(art, art.dataset.icon);
    openScreen("build-screen");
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
    on("build-btn", () => showBuild());
    on("build-back-btn", closeScreens);
    on("settings-btn", () => handlers.onOpenSettings?.());
    on("pause-settings-btn", () => handlers.onOpenPauseSettings?.());
    on("set-test-btn", () => handlers.onTestSfx?.());
    const onChange = (id, fn) => $(id)?.addEventListener("change", fn);
    const onInput = (id, fn) => $(id)?.addEventListener("input", fn);
    onChange("set-motion", (e) => handlers.onSetting("reduceMotion", e.target.checked));
    onChange("set-bloom", (e) => handlers.onSetting("bloom", e.target.checked));
    onChange("set-pixel", (e) => handlers.onSetting("pixel", e.target.checked));
    onChange("set-shake", (e) => handlers.onSetting("shake", e.target.checked));
    onChange("set-trajectory", (e) => handlers.onSetting("trajectory", e.target.checked));
    onChange("set-all-popups", (e) => handlers.onSetting("allPopups", e.target.checked));
    onInput("set-music", (e) => {
      $("set-music-val").textContent = e.target.value;
      handlers.onSetting("musicVolume", Number(e.target.value) / 100);
    });
    onInput("set-sfx", (e) => {
      $("set-sfx-val").textContent = e.target.value;
      handlers.onSetting("sfxVolume", Number(e.target.value) / 100);
    });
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
    on("mab-btn", () => handlers.onMab?.());
    on("wager-btn", () => handlers.onWager?.());
    on("share-btn", copyShare);
    on("opt-motion", (e) => handlers.onSetting("reduceMotion", e.target.checked));
    on("opt-bloom", (e) => handlers.onSetting("bloom", e.target.checked));
    on("opt-pixel", (e) => handlers.onSetting("pixel", e.target.checked));
  }

  // Give the hidden slot cabinet a classic first hand so it never flashes blank.
  ["cherry", "bell", "seven"].forEach((art, i) => drawSlotArt($(`slot-${i}`), art));

  return {
    refs, bind, setHUD, setHudSink, banner, spinSlot, jackpot, toast, popup, setHint, setMuted, setPlayChrome,
    showTitle, showDraft, showGameOver, showPause, showSettings, showMeta, showHow, showLog, showBuild, showWorlds, setTutorial, openScreen, closeScreens,
    isScreenOpen: () => screenOpen,
  };
}
