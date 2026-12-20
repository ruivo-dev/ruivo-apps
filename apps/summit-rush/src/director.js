// Event director: paces one event at a time so runs differ from each other.
//
// It only decides *when* and *what*; the effects live where they belong:
// `gust` and `squall` are read by main.js each frame, `rally` asks the NPC
// crowd for a flyby. Cues are announced through the HUD.
const rand = (a, b) => a + Math.random() * (b - a);

const EVENTS = [
  {
    id: "gust",
    dur: 7,
    cooldown: 28,
    cue: "Gust front",
    start: (d) => { d.gust = 1.6; },
    end: (d) => { d.gust = 0; },
  },
  {
    id: "squall",
    dur: 10,
    cooldown: 45,
    cue: "Squall rolling in",
    when: (d) => d.hasSnow,
    start: (d) => { d.squall = 1; },
    end: (d) => { d.squall = 0; },
  },
  {
    id: "rally",
    dur: 1,
    cooldown: 24,
    cue: "Company!",
    when: (d) => !!d.crowd,
    start: (d) => d.crowd?.rally(),
  },
];

export class Director {
  constructor({ crowd = null, hasSnow = true, onCue = null } = {}) {
    this.crowd = crowd;
    this.hasSnow = hasSnow;
    this.onCue = onCue;
    this.gust = 0;
    this.squall = 0;
    this.event = null;
    this.eventT = 0;
    this.t = rand(14, 20);
    this._cool = new Map();
  }

  reset() {
    this.gust = 0;
    this.squall = 0;
    this.event = null;
    this.eventT = 0;
    this.t = rand(14, 20);
    this._cool.clear();
  }

  get active() {
    return this.event?.id || null;
  }

  update(dt, player) {
    if (!player.alive) return;

    if (this.event) {
      this.eventT -= dt;
      if (this.eventT <= 0) {
        this.event.end?.(this);
        this._cool.set(this.event.id, this.event.cooldown ?? 30);
        this.event = null;
        this.t = rand(18, 32);
      }
      return;
    }

    for (const [id, c] of this._cool) if (c > 0) this._cool.set(id, c - dt);
    this.t -= dt;
    if (this.t > 0) return;

    const pool = EVENTS.filter((e) => !(this._cool.get(e.id) > 0) && e.when?.(this, player) !== false);
    if (!pool.length) {
      this.t = 4;
      return;
    }
    const e = pool[Math.floor(Math.random() * pool.length)];
    this.event = e;
    this.eventT = e.dur;
    e.start?.(this, player);
    this.onCue?.(e.cue, e.id);
  }
}
