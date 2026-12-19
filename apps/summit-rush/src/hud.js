// DOM HUD and overlays.

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.root = $("hud");
    this.speed = $("stat-speed");
    this.alt = $("stat-alt");
    this.score = $("stat-score");
    this.dist = $("stat-dist");
    this.ringFlash = $("ring-flash");
    this.start = $("start");
    this.over = $("over");
    this.overEyebrow = $("over-eyebrow");
    this.overTitle = $("over-title");
    this.overDist = $("over-dist");
    this.overTop = $("over-top");
    this.overRings = $("over-rings");
    this.overScore = $("over-score");
    this.overBest = $("over-best");
  }

  setPlaying(on) {
    this.root.classList.toggle("hidden", !on);
  }

  showStart(on) {
    this.start.classList.toggle("hidden", !on);
  }

  update({ speedKmh, altitude, score, distance }) {
    this.speed.textContent = Math.round(speedKmh);
    this.alt.textContent = Math.max(0, Math.round(altitude));
    this.score.textContent = Math.round(score).toLocaleString("en-US");
    this.dist.textContent = Math.round(distance).toLocaleString("en-US");
  }

  flashRing(text) {
    this.ringFlash.textContent = text;
    this.ringFlash.classList.remove("pop");
    void this.ringFlash.offsetWidth;
    this.ringFlash.classList.add("pop");
  }

  showOver({ title, eyebrow, distance, topSpeed, rings, score, best }) {
    this.overEyebrow.textContent = eyebrow;
    this.overTitle.textContent = title;
    this.overDist.textContent = `${Math.round(distance).toLocaleString("en-US")} m`;
    this.overTop.textContent = `${Math.round(topSpeed)} km/h`;
    this.overRings.textContent = rings;
    this.overScore.textContent = Math.round(score).toLocaleString("en-US");
    this.overBest.textContent = `Best: ${Math.round(best).toLocaleString("en-US")}`;
    this.over.classList.remove("hidden");
  }

  hideOver() {
    this.over.classList.add("hidden");
  }
}
