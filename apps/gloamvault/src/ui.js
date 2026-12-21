// All DOM UI: menu, class select, HUD, upgrade cards, pause, descend, game over.

import { bus } from "./bus.js";
import { CLASS_LIST, CLASSES } from "./classes.js";
import { RARITY } from "./upgrades.js";
import { audio } from "./audio.js";
import { loadSave, resetSave, writeSave } from "./save.js";
import { META_UPGRADES, getMetaRank, metaById, nextRankCost, buyMeta } from "./meta.js";
import {
  todayDaily,
  dailySeed,
  seedLabel,
  randomSeed,
  recordDaily,
  shareText,
} from "./daily.js";
import { achievementState, checkAchievements } from "./achievements.js";
import { normalizeSettings } from "./config.js";

const $ = (id) => document.getElementById(id);

const TYPE_GLYPH = {
  start: "⌂",
  boss: "☠",
  treasure: "◈",
  elite: "✸",
  combat: "·",
};

const RARITY_CLASS = { common: "r-common", rare: "r-rare", epic: "r-epic" };

const ROOM_CONTEXT = {
  start: { glyph: "⌂", label: "Threshold" },
  combat: { glyph: "·", label: "Room cleared" },
  elite: { glyph: "✸", label: "Elite cleared" },
  treasure: { glyph: "◈", label: "Treasure" },
  boss: { glyph: "☠", label: "Sentinel" },
};

const CORNERS = `<span class="card-corners" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;

export class UI {
  constructor() {
    this.screens = {};
    for (const id of ["menu", "class", "shop", "stats", "upgrades", "pause", "descend", "over", "how", "settings"]) {
      this.screens[id] = $(`screen-${id}`);
    }
    this.hud = $("hud");
    this.active = null;
    this.lastClass = null;
    this.dailyMode = false;
    this.currentRun = null;
    this.lastSummary = null;
    // Relics claimed through this UI during the current run, so an offer that
    // is already owned can show its upcoming stack count. Reset per run; the
    // scene never sends ranks in `game:offers`, so this stays purely presentational.
    this.relicCounts = new Map();

    this.renderClassCards();
    this.bind();
    this.refreshMenu();
    this.show("menu");
  }

  // ---------------------------------------------------------------- setup
  bind() {
    const onFirstGesture = () => {
      audio.init();
      document.removeEventListener("pointerdown", onFirstGesture);
    };
    document.addEventListener("pointerdown", onFirstGesture);

    $("btn-play").addEventListener("click", () => {
      audio.play("click");
      this.dailyMode = false;
      this.updateModeBanner();
      this.show("class");
    });
    $("btn-daily").addEventListener("click", () => {
      audio.play("click");
      this.dailyMode = true;
      this.updateModeBanner();
      this.show("class");
    });
    $("btn-shop").addEventListener("click", () => {
      audio.play("click");
      this.renderShop();
      this.show("shop");
    });
    $("btn-shop-close").addEventListener("click", () => {
      audio.play("click");
      this.show("menu");
      this.refreshMenu();
    });
    $("shop-cards").addEventListener("click", (e) => {
      const card = e.target.closest("[data-meta]");
      if (!card) return;
      const upg = metaById(card.dataset.meta);
      const result = buyMeta(card.dataset.meta);
      if (result.ok) {
        audio.play("upgrade");
        this.toast(`${upg?.name ?? "Upgrade"} · rank ${result.rank}`);
      } else {
        audio.play("click");
        this.toast(result.reason === "maxed" ? "Already maxed" : "Not enough gloam");
      }
      this.renderShop();
      this.refreshMenu();
    });
    $("btn-how").addEventListener("click", () => {
      audio.play("click");
      this.show("how");
    });
    $("btn-settings").addEventListener("click", () => {
      audio.play("click");
      this.renderSettings();
      this.show("settings");
    });
    $("screen-settings").addEventListener("click", (e) => {
      const seg = e.target.closest("[data-shake]");
      if (seg) {
        this.setSettings({ shake: seg.dataset.shake });
        return;
      }
      if (e.target.closest("#set-flash")) {
        this.setSettings({ reduceFlash: !loadSave().settings.reduceFlash });
        return;
      }
      if (e.target.closest("#set-outline")) {
        this.setSettings({ enemyOutline: !loadSave().settings.enemyOutline });
      }
    });
    $("btn-stats").addEventListener("click", () => {
      audio.play("click");
      this.renderStats();
      this.show("stats");
    });
    $("btn-reset").addEventListener("click", () => {
      audio.play("click");
      $("reset-confirm").classList.remove("is-hidden");
    });
    $("btn-reset-cancel").addEventListener("click", () => {
      audio.play("click");
      $("reset-confirm").classList.add("is-hidden");
    });
    $("btn-reset-yes").addEventListener("click", () => {
      audio.play("click");
      resetSave();
      $("reset-confirm").classList.add("is-hidden");
      this.renderStats();
      this.refreshMenu();
      this.toast("The vault forgets");
    });
    $("btn-how-close").addEventListener("click", () => {
      audio.play("click");
      this.show("menu");
    });
    for (const el of document.querySelectorAll("[data-back]")) {
      el.addEventListener("click", () => {
        audio.play("click");
        this.show(el.dataset.back);
        if (el.dataset.back === "menu") this.refreshMenu();
      });
    }

    $("class-cards").addEventListener("click", (e) => {
      const card = e.target.closest("[data-class]");
      if (!card) return;
      audio.init();
      audio.play("click");
      this.lastClass = card.dataset.class;
      this.relicCounts.clear();
      const daily = this.dailyMode ? todayDaily() : null;
      const seed = daily ? daily.seed : randomSeed();
      this.currentRun = { seed, daily: daily?.key ?? null, startedAt: Date.now() };
      $("hud-seed").textContent = seedLabel(seed);
      this.launch(() => {
        this.hideAll();
        this.setHud(true);
        bus.emit("ui:class", {
          id: card.dataset.class,
          seed,
          daily: daily?.key ?? null,
        });
      });
    });

    $("upgrade-cards").addEventListener("click", (e) => {
      const card = e.target.closest("[data-upgrade]");
      if (!card || card.classList.contains("is-claimed")) return;
      const id = card.dataset.upgrade;
      const rarity = card.dataset.rarity ?? "common";
      card.classList.add("is-claimed");
      this.relicCounts.set(id, (this.relicCounts.get(id) ?? 0) + 1);
      // Let the claim burst play before the screen closes.
      setTimeout(() => {
        this.hideAll();
        this.flashRelic(rarity);
        bus.emit("ui:upgrade", { id });
      }, 420);
    });

    // Pointer-driven tilt/parallax on the loot cards (mouse only).
    const deck = $("upgrade-cards");
    deck.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const card = e.target.closest("[data-upgrade]");
      if (!card) return;
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      card.style.setProperty("--tilt-x", `${(-y * 7).toFixed(2)}deg`);
      card.style.setProperty("--tilt-y", `${(x * 9).toFixed(2)}deg`);
      card.style.setProperty("--mx", `${((x + 0.5) * 100).toFixed(1)}%`);
      card.style.setProperty("--my", `${((y + 0.5) * 100).toFixed(1)}%`);
    });
    deck.addEventListener("pointerout", (e) => {
      const card = e.target.closest?.("[data-upgrade]");
      if (!card || card.contains(e.relatedTarget)) return;
      for (const prop of ["--tilt-x", "--tilt-y", "--mx", "--my"]) {
        card.style.removeProperty(prop);
      }
    });

    $("btn-resume").addEventListener("click", () => {
      audio.play("click");
      this.hideAll();
      bus.emit("ui:resume");
    });
    $("btn-abandon").addEventListener("click", () => {
      audio.play("click");
      this.hideAll();
      bus.emit("ui:abandon");
    });
    $("btn-descend").addEventListener("click", () => {
      audio.play("click");
      this.hideAll();
      bus.emit("ui:descend");
    });
    $("btn-cashout").addEventListener("click", () => {
      audio.play("click");
      this.hideAll();
      bus.emit("ui:cashout");
    });
    $("btn-retry").addEventListener("click", () => {
      audio.play("click");
      this.relicCounts.clear();
      const dailyKey = this.currentRun?.daily ?? null;
      const seed = dailyKey ? dailySeed(dailyKey) : randomSeed();
      this.currentRun = { seed, daily: dailyKey, startedAt: Date.now() };
      $("hud-seed").textContent = seedLabel(seed);
      this.launch(() => {
        this.hideAll();
        this.setHud(true);
        bus.emit("ui:retry", { classId: this.lastClass, seed, daily: dailyKey });
      });
    });
    $("btn-share").addEventListener("click", async () => {
      audio.play("click");
      const ok = await this.copyText(shareText(this.lastSummary ?? {}));
      this.toast(ok ? "Result copied" : "Could not copy the result");
    });
    $("btn-to-menu").addEventListener("click", () => {
      audio.play("click");
      bus.emit("ui:menu");
      this.show("menu");
      this.setHud(false);
      this.refreshMenu();
    });

    $("pause-btn").addEventListener("click", () => bus.emit("ui:pause-request"));
    $("mute-btn").addEventListener("click", () => {
      audio.init();
      const muted = audio.toggleMuted();
      $("mute-btn").textContent = muted ? "∅" : "♪";
      $("mute-btn").classList.toggle("is-off", muted);
    });

    for (const [id, evt] of [
      ["touch-dash", "input:dash"],
      ["touch-ability", "input:ability"],
    ]) {
      const el = $(id);
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this.buzz(id === "touch-dash" ? 8 : 12);
        bus.emit(evt);
      });
    }

    bus.on("boot:ready", () => this.show("menu"));
    bus.on("hud", (s) => this.updateHud(s));
    bus.on("map", (m) => this.renderMap(m));
    bus.on("game:offers", (d) => this.showUpgrades(d));
    bus.on("game:descend-offer", (d) => this.showDescend(d));
    bus.on("game:over", (d) => this.showOver(d));
    bus.on("game:pause", (d) => {
      $("pause-sub").textContent = `Floor ${d.floor} · ${d.className}`;
      this.show("pause");
    });
    bus.on("game:resume", () => this.hideAll());
    bus.on("game:boss", (d) => this.updateBoss(d));
    bus.on("game:toast", ({ text }) => this.toast(text));
    bus.on("game:hurt", () => {
      this.buzz(18);
      const el = $("hurt");
      if (!el) return;
      el.classList.add("is-on");
      clearTimeout(this.hurtTimer);
      this.hurtTimer = setTimeout(() => el.classList.remove("is-on"), 170);
    });

    const save = loadSave();
    $("mute-btn").textContent = save.muted ? "∅" : "♪";
    $("mute-btn").classList.toggle("is-off", !!save.muted);

    if (window.matchMedia("(pointer: coarse)").matches) {
      document.body.classList.add("is-touch");
    }
  }

  renderClassCards() {
    $("class-cards").innerHTML = CLASS_LIST.map((c) => {
      const hpPct = Math.round((c.hp / 130) * 100);
      const spdPct = Math.round((c.speed / 245) * 100);
      const dpsPct = Math.round(((c.damage * c.attackRate) / 40) * 100);
      return `
        <button class="class-card" data-class="${c.id}" style="--accent:${c.css}">
          ${CORNERS}
          <span class="class-head">
            <span class="class-medallion" aria-hidden="true"><span class="class-glyph">${c.glyph}</span></span>
            <span class="class-role">${c.role}</span>
          </span>
          <h3>${c.name}</h3>
          <p class="class-blurb">${c.blurb}</p>
          <div class="class-bars">
            <div class="cbar"><span>HP</span><i style="width:${hpPct}%"></i><b>${c.hp}</b></div>
            <div class="cbar"><span>SPD</span><i style="width:${spdPct}%"></i><b>${c.speed}</b></div>
            <div class="cbar"><span>DPS</span><i style="width:${Math.min(100, dpsPct)}%"></i><b>${Math.round(c.damage * c.attackRate)}</b></div>
          </div>
          <div class="class-kit">
            <p><span>Passive</span> <b>${c.passive.name}</b> - ${c.passive.desc}</p>
            <p><span>Ability</span> <b>${c.ability.name}</b> - ${c.ability.desc}</p>
          </div>
          <span class="class-enter">Enter the vault <span aria-hidden="true">→</span></span>
        </button>`;
    }).join("");
  }

  // ---------------------------------------------------------------- screens
  show(name) {
    this.active = name;
    for (const [key, el] of Object.entries(this.screens)) {
      el.classList.toggle("is-hidden", key !== name);
    }
    if (name === "menu") this.setHud(false);
    if (name === "class") this.setHud(false);
    if (name === "over") this.setHud(false);
  }

  hideAll() {
    this.active = null;
    for (const el of Object.values(this.screens)) el.classList.add("is-hidden");
  }

  setHud(visible) {
    this.hud.classList.toggle("is-hidden", !visible);
    document.body.classList.toggle("is-playing", visible);
  }

  // Short haptic taps on phones that support them; silently ignored elsewhere.
  buzz(ms) {
    try {
      navigator.vibrate?.(ms);
    } catch {
      /* unsupported or blocked */
    }
  }

  // Fade the screen out, run the transition, then fade back in. The fade
  // always clears, even if the transition throws.
  launch(fn) {
    const fade = $("fade");
    fade.classList.add("is-on");
    setTimeout(() => {
      try {
        fn();
      } catch (err) {
        console.error(err);
      } finally {
        setTimeout(() => fade.classList.remove("is-on"), 140);
      }
    }, 280);
  }

  refreshMenu() {
    const save = loadSave();
    $("menu-best").textContent = save.bestFloor ?? 0;
    $("menu-gloam").textContent = save.gloam ?? 0;
    $("menu-runs").textContent = save.runs ?? 0;
    const daily = todayDaily();
    const played = daily.record?.runs
      ? ` · played · best floor ${daily.record.bestFloor ?? 0}`
      : "";
    $("daily-line").textContent = `Daily Vault ${daily.date} · seed ${daily.label}${played}`;
  }

  updateModeBanner() {
    const el = $("class-mode");
    if (!this.dailyMode) {
      el.classList.add("is-hidden");
      el.textContent = "";
      return;
    }
    const daily = todayDaily();
    const best = daily.record?.runs
      ? ` · best floor ${daily.record.bestFloor ?? 0}`
      : "";
    el.classList.remove("is-hidden");
    el.innerHTML = `<span class="mode-tag">Daily Vault</span> ${daily.date} · seed <b>${daily.label}</b>${best}`;
  }

  // ---------------------------------------------------------------- settings
  renderSettings() {
    const s = loadSave().settings;
    for (const el of document.querySelectorAll("#screen-settings [data-shake]")) {
      el.setAttribute("aria-pressed", String(el.dataset.shake === s.shake));
    }
    $("set-flash").setAttribute("aria-checked", String(!!s.reduceFlash));
    $("set-outline").setAttribute("aria-checked", String(!!s.enemyOutline));
  }

  setSettings(patch) {
    const next = normalizeSettings({ ...loadSave().settings, ...patch });
    writeSave({ settings: next });
    // The live GameScene listens for this and re-applies every effect gate.
    bus.emit("settings:changed", next);
    this.renderSettings();
    audio.play("click");
  }

  // Clipboard with the old textarea fallback for browsers that lack it.
  async copyText(text) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* permission or insecure context: fall through */
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  renderShop() {
    const gloam = loadSave().gloam ?? 0;
    $("shop-gloam").textContent = gloam;
    $("shop-cards").innerHTML = META_UPGRADES.map((upg) => {
      const rank = getMetaRank(upg.id);
      const cost = nextRankCost(upg);
      const maxed = cost === null;
      const affordable = !maxed && gloam >= cost;
      const state = maxed ? "is-maxed" : affordable ? "is-affordable" : "is-locked";
      const cls = upg.classId ? CLASSES[upg.classId] : null;
      const pips = Array.from(
        { length: upg.maxRank },
        (_, i) => `<i${i < rank ? ' class="is-on"' : ""}></i>`,
      ).join("");
      return `
        <button class="meta-card ${state}" data-meta="${upg.id}" aria-disabled="${maxed || !affordable}">
          ${CORNERS}
          <span class="meta-top">
            <span class="meta-medallion" aria-hidden="true"><span class="meta-icon">${upg.icon}</span></span>
            <span class="meta-tag"${cls ? ` style="--tag:${cls.css}"` : ""}>${cls ? cls.name : "All classes"}</span>
          </span>
          <span class="meta-name">${upg.name}</span>
          <span class="meta-desc">${upg.desc}</span>
          <span class="meta-foot">
            <span class="rank-pips" role="img" aria-label="Rank ${rank} of ${upg.maxRank}">${pips}</span>
            <span class="meta-buy">${maxed ? "Maxed" : `<span class="shard" aria-hidden="true">◆</span> ${cost}`}</span>
          </span>
        </button>`;
    }).join("");
  }

  formatTime(seconds = 0) {
    const s = Math.max(0, Math.round(seconds));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
    return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
  }

  renderStats() {
    const save = loadSave();
    const earned = (save.gloam ?? 0) + (save.spent ?? 0);
    const days = Object.values(save.daily ?? {}).filter((d) => (d?.runs ?? 0) > 0)
      .length;
    const totals = [
      ["Runs", save.runs ?? 0],
      ["Best floor", save.bestFloor ?? 0],
      ["Kills", save.kills ?? 0],
      ["Sentinels", save.bossKills ?? 0],
      ["Rooms", save.totalRooms ?? 0],
      ["Gloam earned", earned],
      ["Gloam spent", save.spent ?? 0],
      ["Time in vault", this.formatTime(save.playTime)],
      ["Daily vaults", days],
    ];
    $("stats-totals").innerHTML = totals
      .map(
        ([label, value]) =>
          `<div class="stat-tile"><span>${label}</span><b>${value}</b></div>`,
      )
      .join("");

    $("stats-classes").innerHTML = CLASS_LIST.map((c) => {
      const runs = save.classPlays?.[c.id] ?? 0;
      const best = save.classBest?.[c.id] ?? 0;
      return `
        <div class="class-stat" style="--accent:${c.css}">
          <span class="class-stat-name"><span aria-hidden="true">${c.glyph}</span> ${c.name}</span>
          <span class="class-stat-row"><span>Runs</span><b>${runs}</b></span>
          <span class="class-stat-row"><span>Best floor</span><b>${best}</b></span>
        </div>`;
    }).join("");

    const state = achievementState();
    const unlocked = state.filter((a) => a.unlockedAt).length;
    $("achv-count").textContent = `${unlocked} / ${state.length}`;
    $("achv-grid").innerHTML = state
      .map(
        (a) => `
        <div class="achv ${a.unlockedAt ? "is-unlocked" : "is-locked"}">
          <span class="achv-icon" aria-hidden="true">${a.icon}</span>
          <span class="achv-body">
            <span class="achv-name">${a.name}</span>
            <span class="achv-desc">${a.desc}</span>
          </span>
          <span class="achv-state">${a.unlockedAt ? "Unlocked" : "Locked"}</span>
        </div>`,
      )
      .join("");
  }

  showUpgrades({ offers, floor, room }) {
    const ctx = ROOM_CONTEXT[room] ?? ROOM_CONTEXT.combat;
    $("upgrade-eyebrow").textContent = `${ctx.glyph} ${ctx.label} · Floor ${floor}`;
    $("upgrade-cards").innerHTML = offers
      .map((o, i) => {
        const owned = this.relicCounts.get(o.id) ?? 0;
        const cursed = o.name.startsWith("☠");
        const badge = owned
          ? `×${owned + 1}`
          : cursed
            ? "Curse"
            : "New";
        const badgeCls = owned || cursed ? "" : " is-new";
        return `
        <button class="upgrade-card ${RARITY_CLASS[o.rarity]}${cursed ? " is-cursed" : ""}"
          data-upgrade="${o.id}" data-rarity="${o.rarity}" style="--i:${i}"
          aria-label="${o.name} - ${RARITY[o.rarity].label}${owned ? `, stack ${owned + 1}` : ""}. ${o.desc}">
          <span class="up-frame" aria-hidden="true"></span>
          ${CORNERS}
          <span class="up-head">
            <span class="up-rarity"><span class="up-gem" aria-hidden="true"></span>${RARITY[o.rarity].label}</span>
            <span class="up-badge${badgeCls}" aria-hidden="true">${badge}</span>
          </span>
          <span class="up-medallion" aria-hidden="true">
            <span class="up-icon">${o.icon}</span>
            <span class="up-burst">${"<i></i>".repeat(10)}</span>
          </span>
          <span class="up-name">${o.name}</span>
          <span class="up-desc">${o.desc}</span>
          <span class="up-take">Claim <span aria-hidden="true">→</span></span>
        </button>`;
      })
      .join("");
    this.show("upgrades");
  }

  showDescend({ floor, hp, maxHp, kills, gloam }) {
    $("descend-floor").textContent = floor;
    $("descend-stats").innerHTML = `
      <span>HP <b>${hp} / ${maxHp}</b></span>
      <span>Kills <b>${kills}</b></span>
      <span>Gloam <b>${gloam}</b></span>`;
    this.show("descend");
  }

  showOver(d) {
    const titles = {
      death: ["The vault keeps you", "You fell. The gloam you gathered is still yours."],
      cashout: ["You escape the vault", "Spoils in hand, you climb back into the light."],
      abandon: ["You leave the dark", "Some runs end on your own terms."],
    };
    const [title, sub] = titles[d.reason] ?? titles.death;
    const dailyKey = d.daily ?? this.currentRun?.daily ?? null;
    const seed = d.seed ?? this.currentRun?.seed ?? 0;
    let dailyBest = null;
    if (dailyKey) {
      const entry = recordDaily(dailyKey, {
        floor: d.floor,
        kills: d.kills,
        gloam: d.gloam,
        duration: d.duration,
        classId: d.classId,
      });
      dailyBest = entry.bestFloor;
    }
    this.lastSummary = { ...d, seed, daily: dailyKey };
    $("over-eyebrow").textContent = dailyKey
      ? `Daily Vault · ${d.reason === "death" ? "Run ended" : "Run complete"}`
      : d.reason === "death"
        ? "Run ended"
        : "Run complete";
    $("over-title").textContent = title;
    $("over-sub").textContent = dailyKey
      ? `${sub} Daily best: floor ${dailyBest ?? d.floor}.`
      : sub;
    const mins = Math.floor(d.duration / 60);
    const secs = String(d.duration % 60).padStart(2, "0");
    $("over-stats").innerHTML = `
      <div><span>Class</span><b style="color:${d.classCss}">${d.glyph} ${d.className}</b></div>
      <div><span>Floor reached</span><b>${d.floor}</b></div>
      <div><span>Kills</span><b>${d.kills}</b></div>
      <div><span>Rooms cleared</span><b>${d.rooms}</b></div>
      <div><span>Bosses felled</span><b>${d.bossKills}</b></div>
      <div><span>Time</span><b>${mins}:${secs}</b></div>
      <div><span>Best floor</span><b>${d.best}</b></div>
      <div><span>Seed</span><b>${seedLabel(seed)}</b></div>`;
    $("over-gloam").textContent = `+${d.gloam}`;
    const fresh = checkAchievements({
      ...d,
      seed,
      daily: dailyKey,
      noHitRooms: d.noHitRooms ?? 0,
      curses: d.curses ?? 0,
    });
    this.show("over");
    fresh.forEach((a, i) => {
      setTimeout(
        () => this.toast(`Achievement · ${a.name}`, "achv"),
        600 + i * 650,
      );
    });
  }

  updateBoss(d) {
    const wrap = $("boss-wrap");
    if (!d) {
      wrap.classList.add("is-hidden");
      return;
    }
    wrap.classList.remove("is-hidden");
    $("boss-name").textContent = d.name;
    const bossPct = Math.max(0, (d.hp / d.maxHp) * 100);
    $("boss-fill").style.width = `${bossPct}%`;
    $("boss-hp").textContent = `${Math.max(0, Math.round(d.hp))} / ${d.maxHp}`;
    wrap.classList.toggle("is-critical", bossPct <= 25);
    $("boss-bar").setAttribute("aria-valuenow", String(Math.round(bossPct)));
    $("boss-bar").setAttribute("aria-valuetext", `${d.name} ${Math.max(0, Math.round(d.hp))} / ${d.maxHp}`);
  }

  // Edge flash in the relic's rarity colour once the claim resolves.
  flashRelic(rarity) {
    const el = $("relic-flash");
    if (!el) return;
    el.style.setProperty("--flash", RARITY[rarity]?.css ?? "#5eead4");
    el.classList.remove("is-on");
    void el.offsetWidth;
    el.classList.add("is-on");
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => el.classList.remove("is-on"), 900);
  }

  // ---------------------------------------------------------------- HUD
  updateHud(s) {
    const pct = Math.max(0, Math.min(1, s.hp / s.maxHp));
    $("hp-fill").style.width = `${pct * 100}%`;
    $("hp-fill").classList.toggle("is-low", pct < 0.3);
    $("hp-bar").setAttribute("aria-valuenow", String(Math.round(pct * 100)));
    $("hp-bar").setAttribute("aria-valuetext", `${Math.round(s.hp)} / ${Math.round(s.maxHp)}`);
    $("hp-text").textContent = `${s.hp} / ${s.maxHp}`;
    const lag = $("hp-lag");
    if (lag) lag.style.width = `${pct * 100}%`;
    $("hurt").classList.toggle("is-low", pct < 0.25 && s.hp > 0);
    $("hud-glyph").textContent = s.glyph;
    $("hud-glyph").style.color = s.classCss;
    $("hud-glyph").style.borderColor = s.classCss;
    $("floor-pill").textContent = `FLOOR ${s.floor} · ${s.theme.toUpperCase()}`;
    $("gloam-count").textContent = s.gloam;
    $("hud-damage").textContent = `${s.damage} dmg`;
    $("hud-crit").textContent = `${s.crit}% crit`;
    $("ability-name").textContent = s.abilityName;

    const ring = (el, frac, color) => {
      const deg = Math.round(Math.max(0, Math.min(1, frac)) * 360);
      el.style.background = `conic-gradient(${color} ${deg}deg, rgba(255,255,255,0.07) ${deg}deg)`;
      el.classList.toggle("is-ready", frac >= 1);
    };
    ring($("dash-ring"), s.dash, "#8fa0b8");
    ring($("ability-ring"), s.ability, s.classCss);
  }

  renderMap(m) {
    const el = $("minimap");
    el.style.gridTemplateColumns = `repeat(${m.cols}, 1fr)`;
    el.innerHTML = m.rooms
      .map((r) => {
        const known = r.visited || r.current;
        const cls = [
          "mm-cell",
          `mm-${r.type}`,
          r.cleared ? "mm-cleared" : "",
          r.current ? "mm-current" : "",
          known ? "mm-known" : "mm-unknown",
        ].join(" ");
        return `<span class="${cls}" style="grid-column:${r.x + 1};grid-row:${r.y + 1}">${known ? TYPE_GLYPH[r.type] ?? "" : ""}</span>`;
      })
      .join("");
  }

  toast(text, kind = "") {
    const el = document.createElement("div");
    el.className = kind ? `toast is-${kind}` : "toast";
    el.textContent = text;
    $("toasts").append(el);
    setTimeout(() => el.remove(), 2400);
  }
}
