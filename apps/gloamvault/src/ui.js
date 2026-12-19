// All DOM UI: menu, class select, HUD, upgrade cards, pause, descend, game over.

import { bus } from "./bus.js";
import { CLASS_LIST, CLASSES } from "./classes.js";
import { RARITY } from "./upgrades.js";
import { audio } from "./audio.js";
import { loadSave } from "./save.js";
import { META_UPGRADES, getMetaRank, metaById, nextRankCost, buyMeta } from "./meta.js";

const $ = (id) => document.getElementById(id);

const TYPE_GLYPH = {
  start: "⌂",
  boss: "☠",
  treasure: "◈",
  elite: "✸",
  combat: "·",
};

const RARITY_CLASS = { common: "r-common", rare: "r-rare", epic: "r-epic" };

export class UI {
  constructor() {
    this.screens = {};
    for (const id of ["menu", "class", "shop", "upgrades", "pause", "descend", "over", "how"]) {
      this.screens[id] = $(`screen-${id}`);
    }
    this.hud = $("hud");
    this.active = null;
    this.lastClass = null;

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
      if (
        window.matchMedia("(pointer: coarse)").matches &&
        window.matchMedia("(orientation: portrait)").matches
      ) {
        this.toast("Rotate your phone for a bigger vault");
      }
      this.launch(() => {
        this.hideAll();
        this.setHud(true);
        bus.emit("ui:class", { id: card.dataset.class });
      });
    });

    $("upgrade-cards").addEventListener("click", (e) => {
      const card = e.target.closest("[data-upgrade]");
      if (!card) return;
      audio.play("click");
      this.hideAll();
      bus.emit("ui:upgrade", { id: card.dataset.upgrade });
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
      this.launch(() => {
        this.hideAll();
        this.setHud(true);
        bus.emit("ui:retry", { classId: this.lastClass });
      });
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
          <div class="class-glyph">${c.glyph}</div>
          <div class="class-role">${c.role}</div>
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
  }

  // Fade the screen out, run the transition, then fade back in.
  launch(fn) {
    const fade = $("fade");
    fade.classList.add("is-on");
    setTimeout(() => {
      fn();
      setTimeout(() => fade.classList.remove("is-on"), 140);
    }, 280);
  }

  refreshMenu() {
    const save = loadSave();
    $("menu-best").textContent = save.bestFloor ?? 0;
    $("menu-gloam").textContent = save.gloam ?? 0;
    $("menu-runs").textContent = save.runs ?? 0;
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
          <span class="meta-top">
            <span class="meta-icon" aria-hidden="true">${upg.icon}</span>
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

  showUpgrades({ offers, floor, room }) {
    $("upgrade-eyebrow").textContent =
      room === "treasure"
        ? `Treasure · floor ${floor}`
        : `Floor ${floor} · room cleared`;
    $("upgrade-cards").innerHTML = offers
      .map(
        (o) => `
        <button class="upgrade-card ${RARITY_CLASS[o.rarity]}" data-upgrade="${o.id}">
          <span class="up-rarity">${RARITY[o.rarity].label}</span>
          <span class="up-icon">${o.icon}</span>
          <span class="up-name">${o.name}</span>
          <span class="up-desc">${o.desc}</span>
          <span class="up-take">Claim <span aria-hidden="true">→</span></span>
        </button>`,
      )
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
    $("over-eyebrow").textContent =
      d.reason === "death" ? "Run ended" : "Run complete";
    $("over-title").textContent = title;
    $("over-sub").textContent = sub;
    const mins = Math.floor(d.duration / 60);
    const secs = String(d.duration % 60).padStart(2, "0");
    $("over-stats").innerHTML = `
      <div><span>Class</span><b style="color:${d.classCss}">${d.glyph} ${d.className}</b></div>
      <div><span>Floor reached</span><b>${d.floor}</b></div>
      <div><span>Kills</span><b>${d.kills}</b></div>
      <div><span>Rooms cleared</span><b>${d.rooms}</b></div>
      <div><span>Bosses felled</span><b>${d.bossKills}</b></div>
      <div><span>Time</span><b>${mins}:${secs}</b></div>
      <div><span>Best floor</span><b>${d.best}</b></div>`;
    $("over-gloam").textContent = `+${d.gloam}`;
    this.show("over");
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
    $("boss-bar").setAttribute("aria-valuenow", String(Math.round(bossPct)));
    $("boss-bar").setAttribute("aria-valuetext", `${d.name} ${Math.max(0, Math.round(d.hp))} / ${d.maxHp}`);
  }

  // ---------------------------------------------------------------- HUD
  updateHud(s) {
    const pct = Math.max(0, Math.min(1, s.hp / s.maxHp));
    $("hp-fill").style.width = `${pct * 100}%`;
    $("hp-fill").classList.toggle("is-low", pct < 0.3);
    $("hp-bar").setAttribute("aria-valuenow", String(Math.round(pct * 100)));
    $("hp-bar").setAttribute("aria-valuetext", `${Math.round(s.hp)} / ${Math.round(s.maxHp)}`);
    $("hp-text").textContent = `${s.hp} / ${s.maxHp}`;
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

  toast(text) {
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = text;
    $("toasts").append(el);
    setTimeout(() => el.remove(), 2400);
  }
}
