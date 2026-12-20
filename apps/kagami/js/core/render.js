// IsoRenderer: the 2:1 isometric renderer every KAGAMI module draws through.
//
// Pipeline (pixel-game architecture §2, adapted to the 480x270 art target):
//   scene (480x270)  world art, sprites, tiles      -> multiplied by the light map
//   light (120x68)   ambient + additive lights       -> soft by design, 1/4 res
//   glow  (120x68)   emissive halos                  -> added, never lights the art
//   fx    (480x270)  particles, shards, cracks       -> unlit, whole pixels
//   hud   (480x270)  unlit UI text and panels        -> drawn last, never lit
// one composite per frame into the visible canvas, which is CSS-scaled by an
// integer factor only.
//
// Depth: every draw is queued with a sort key and flushed at end():
//   (x + y), then z, then stable id. That is the painter's algorithm for an
// isometric floor.
//
// No per-frame allocations: the command pool, sort index array, light sprites and
// sprite variants are reused across frames.

import { VIEW_W, VIEW_H, TILE_W, TILE_H, WALL_STEP } from './constants.js';
import { bakeRadial, fillEllipse, withAlpha } from './pixel.js';

const CMD_TILE = 1;
const CMD_SPRITE = 2;
const CMD_CUSTOM = 3;
const NO_OPTS = Object.freeze({ flip: false, tint: null, alpha: 1, frame: 0 });
const MAX_FLASH_STEPS = 16;

export class IsoRenderer {
  constructor(canvas, { width = VIEW_W, height = VIEW_H, tileW = TILE_W, tileH = TILE_H } = {}) {
    this.view = canvas;
    this.width = width;
    this.height = height;
    this.tileW = tileW;
    this.tileH = tileH;
    this.halfW = tileW / 2;
    this.halfH = tileH / 2;

    canvas.width = width;
    canvas.height = height;
    this.viewCtx = canvas.getContext('2d');
    this.viewCtx.imageSmoothingEnabled = false;

    const mk = (w, h) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      return [c, ctx];
    };
    [this.scene, this.ctx] = mk(width, height);
    [this.fx, this.fxCtx] = mk(width, height);
    [this.hud, this.hudCtx] = mk(width, height);
    [this.light, this.lightCtx] = mk(width >> 2, height >> 2);
    [this.glow, this.glowCtx] = mk(width >> 2, height >> 2);
    [this.lit, this.litCtx] = mk(width, height);

    this.camera = { x: 0, y: 0 };
    this.ambient = 'rgb(74,86,112)';
    this.background = '#0b0a12';
    this.tintColor = null;
    this.tintAlpha = 0;
    this.vignetteStrength = 0.55;
    this.flash = 0;

    // command pool + reused sort index array
    this._cmds = [];
    this._order = [];
    this._n = 0;
    this._seq = 0;
    this._cmp = (a, b) => {
      const A = this._cmds[a], B = this._cmds[b];
      return (A.x + A.y) - (B.x + B.y) || A.z - B.z || A.id - B.id;
    };

    this._lightCache = [];
    this._glowCache = [];
    this._scratch = null;

    this._flashStrings = [];
    for (let i = 0; i < MAX_FLASH_STEPS; i++) {
      this._flashStrings.push(withAlpha('#c8e1ff', (i / (MAX_FLASH_STEPS - 1)) * 0.05));
    }

    this._vignette = null;
    this.drawCalls = 0;
    this.scale = 0;
    this.fit();
    if (typeof window !== 'undefined') window.addEventListener('resize', () => this.fit());
  }

  // Integer scaling only: the backing store never changes with the window.
  fit() {
    const s = Math.max(1, Math.floor(Math.min(window.innerWidth / this.width, window.innerHeight / this.height)));
    if (s === this.scale) return s;
    this.scale = s;
    this.view.style.width = `${this.width * s}px`;
    this.view.style.height = `${this.height * s}px`;
    return s;
  }

  // ---- projection -------------------------------------------------------

  // World (tile units, z in 8px steps) -> view pixels, allocating. Tooling / UI use.
  toScreen(wx, wy, wz = 0) {
    return {
      x: (wx - wy) * this.halfW - this.camera.x,
      y: (wx + wy) * this.halfH - wz * WALL_STEP - this.camera.y,
    };
  }

  // View pixels -> world tile coordinates on the z = 0 plane.
  toWorld(sx, sy) {
    const X = sx + this.camera.x;
    const Y = sy + this.camera.y;
    return {
      x: (X / this.halfW + Y / this.halfH) / 2,
      y: (Y / this.halfH - X / this.halfW) / 2,
    };
  }

  // Hot-path projection: numbers only.
  sx(wx, wy) { return (wx - wy) * this.halfW - this.camera.x; }
  sy(wx, wy, wz = 0) { return (wx + wy) * this.halfH - wz * WALL_STEP - this.camera.y; }

  // ---- frame lifecycle --------------------------------------------------

  begin() {
    this._n = 0;
    this._seq = 0;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.fillStyle = this.background;
    this.ctx.fillRect(0, 0, this.width, this.height);
    this.fxCtx.clearRect(0, 0, this.width, this.height);
    this.hudCtx.clearRect(0, 0, this.width, this.height);
    this.glowCtx.globalCompositeOperation = 'source-over';
    this.glowCtx.fillStyle = '#000';
    this.glowCtx.fillRect(0, 0, this.glow.width, this.glow.height);
    this.glowCtx.globalCompositeOperation = 'lighter';
    this.lightCtx.globalCompositeOperation = 'source-over';
    this.lightCtx.fillStyle = this.ambient;
    this.lightCtx.fillRect(0, 0, this.light.width, this.light.height);
    this.lightCtx.globalCompositeOperation = 'lighter';
  }

  end() {
    this._flush();
    this._composite();
  }

  _cmd(kind) {
    let c = this._cmds[this._n];
    if (!c) c = this._cmds[this._n] = { kind: 0, x: 0, y: 0, z: 0, id: 0, a: 0, b: 0, c: 0, o: null, o2: null };
    this._n++;
    c.kind = kind;
    c.id = this._seq++;
    c.o2 = null;
    return c;
  }

  // ---- queued draws -----------------------------------------------------

  drawTile(tileset, tx, ty, tz = 0, frame = 0) {
    const c = this._cmd(CMD_TILE);
    c.x = tx + 0.5;               // centre of the footprint: comparable with sprite keys
    c.y = ty + 0.5;
    c.z = tz;
    c.a = tx;
    c.b = ty;
    c.o = tileset;
    c.o2 = frame;
  }

  drawSprite(sprite, wx, wy, wz = 0, opts = NO_OPTS) {
    const c = this._cmd(CMD_SPRITE);
    c.x = wx;
    c.y = wy;
    c.z = wz;
    c.o = sprite;
    c.a = opts.flip ? 1 : 0;
    c.b = opts.frame || 0;
    c.c = opts.alpha === undefined ? 1 : opts.alpha;
    c.o2 = opts.tint || null;
  }

  // Custom draw in the depth sort. `fn(sceneCtx, renderer)` runs at flush time.
  // The four-argument form is a no-op marker kept for the contract.
  pushSortKey(x, y, z, id, fn = null) {
    const c = this._cmd(CMD_CUSTOM);
    c.x = x;
    c.y = y;
    c.z = z;
    c.id = id;
    c.o = fn;
  }

  _flush() {
    const n = this._n;
    if (n === 0) { this.drawCalls = 0; return; }
    const order = this._order;
    for (let i = 0; i < n; i++) order[i] = i;
    order.length = n;
    order.sort(this._cmp);
    const ctx = this.ctx;
    for (let i = 0; i < n; i++) {
      const c = this._cmds[order[i]];
      if (c.kind === CMD_TILE) this._drawTileCmd(ctx, c);
      else if (c.kind === CMD_SPRITE) this._drawSpriteCmd(ctx, c);
      else if (c.kind === CMD_CUSTOM && c.o) c.o(ctx, this);
    }
    this.drawCalls = n;
    this._n = 0;
  }

  _drawTileCmd(ctx, c) {
    const tileset = c.o;
    const img = this._tileImage(tileset, c.o2);
    if (!img) return;
    const def = tileset.tiles[c.o2];
    const hgt = def && def.height ? def.height * WALL_STEP : 0;
    const X = Math.round((c.a - c.b) * this.halfW - this.camera.x);
    // +1: a tile footprint [tx,tx+1]x[ty,ty+1] is centred at (tx+.5, ty+.5)
    const Y = Math.round((c.a + c.b + 1) * this.halfH - c.z * WALL_STEP - this.camera.y);
    ctx.drawImage(img, X - this.halfW, Y - this.halfH - hgt);
  }

  _tileImage(tileset, frame) {
    if (!tileset._cache) tileset._cache = new Map();
    let img = tileset._cache.get(frame);
    if (img === undefined) {
      const def = tileset.tiles[frame];
      img = def ? this._bakeTile(def) : null;
      tileset._cache.set(frame, img);
    }
    return img;
  }

  // A tile is a diamond top face plus, for anything with height, two prism
  // sides. Three tones from one light (moon upper-left).
  _bakeTile(def) {
    const hgt = (def.height || 0) * WALL_STEP;
    const w = this.tileW, h = this.tileH + hgt;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const cx = w / 2, cy = this.halfH;     // centre of the top diamond

    if (hgt > 0) {
      // prism sides: for each column, from the diamond's lower edge down hgt
      for (let x = 0; x < w; x++) {
        const dx = Math.abs(x - cx) + 0.5;
        const edge = cy + (this.halfH - dx / 2);
        if (edge < cy) continue;
        const top = Math.round(edge);
        const col = x < cx ? def.sideL || def.top : def.sideR || def.top;
        g.fillStyle = col;
        g.fillRect(x, top, 1, hgt + 1);
      }
      // a darker base line where the prism meets the floor
      g.fillStyle = def.base || '#0b0a12';
      for (let x = 0; x < w; x++) {
        const dx = Math.abs(x - cx) + 0.5;
        const edge = Math.round(cy + (this.halfH - dx / 2));
        if (edge >= cy) g.fillRect(x, edge + hgt, 1, 1);
      }
    }

    // top face, scanline diamond
    for (let y = 0; y < this.tileH; y++) {
      const hw = Math.round(2 * (this.halfH - Math.abs(y + 0.5 - cy)));
      if (hw <= 0) continue;
      g.fillStyle = def.top;
      g.fillRect(Math.round(cx - hw), y, hw * 2, 1);
      // moon rim on the upper-left edge, shade on the lower-right
      if (y < cy && def.rim) { g.fillStyle = def.rim; g.fillRect(Math.round(cx - hw), y, 1, 1); }
      if (def.shade) { g.fillStyle = def.shade; g.fillRect(Math.round(cx + hw) - 1, y, 1, 1); }
    }
    // hand-placed detail pixels (water glints, path seams): [dx, dy, w, colour]
    if (def.deco) {
      for (const [dx, dy, w, col] of def.deco) {
        g.fillStyle = col;
        g.fillRect(Math.round(cx + dx), dy, w, 1);
      }
    }
    return c;
  }

  _spriteImage(sprite, frame, flip) {
    let img = sprite.frames[frame] || sprite.frames[0];
    if (flip) {
      if (!sprite.flipped) {
        sprite.flipped = sprite.frames.map((src) => {
          const c = document.createElement('canvas');
          c.width = src.width; c.height = src.height;
          const g = c.getContext('2d');
          g.imageSmoothingEnabled = false;
          g.translate(src.width, 0);
          g.scale(-1, 1);
          g.drawImage(src, 0, 0);
          return c;
        });
      }
      img = sprite.flipped[frame] || sprite.flipped[0];
    }
    return img;
  }

  _drawSpriteCmd(ctx, c) {
    const sprite = c.o;
    const img = this._spriteImage(sprite, c.b, c.a === 1);
    if (!img) return;
    const ax = c.a === 1 ? sprite.w - sprite.ax : sprite.ax;
    const X = Math.round((c.x - c.y) * this.halfW - this.camera.x) - ax;
    const Y = Math.round((c.x + c.y) * this.halfH - c.z * WALL_STEP - this.camera.y) - sprite.ay;

    if (sprite.shadow) {
      fillEllipse(ctx, X + ax, Y + sprite.ay, sprite.shadow.rx, sprite.shadow.ry || sprite.shadow.rx / 2, sprite.shadow.color || 'rgba(11,10,18,0.45)');
    }

    let src = img;
    if (c.o2) {
      // tint = a warm per-channel gain over the sprite, never a mix to white
      if (!this._scratch || this._scratch.width < sprite.w || this._scratch.height < sprite.h) {
        this._scratch = document.createElement('canvas');
        this._scratch.width = Math.max(64, sprite.w);
        this._scratch.height = Math.max(64, sprite.h);
      }
      const s = this._scratch, sg = s.getContext('2d');
      sg.clearRect(0, 0, s.width, s.height);
      sg.globalCompositeOperation = 'source-over';
      sg.drawImage(img, 0, 0);
      sg.globalCompositeOperation = 'source-atop';
      sg.fillStyle = c.o2;
      sg.fillRect(0, 0, sprite.w, sprite.h);
      sg.globalCompositeOperation = 'source-over';
      src = s;
    }
    if (c.c < 1) ctx.globalAlpha = c.c;
    ctx.drawImage(src, 0, 0, sprite.w, sprite.h, X, Y, sprite.w, sprite.h);
    if (c.c < 1) ctx.globalAlpha = 1;
  }

  // ---- lights -----------------------------------------------------------

  _lightSprite(radius, color) {
    let it = null;
    for (let i = 0; i < this._lightCache.length; i++) {
      const q = this._lightCache[i];
      if (q.radius === radius && q.color === color) { it = q; break; }
    }
    if (!it) {
      it = { radius, color, canvas: bakeRadial(color, radius) };
      this._lightCache.push(it);
    }
    return it;
  }

  lightAdd(x, y, radius, color = '#ff8a5c', strength = 1) {
    const it = this._lightSprite(radius, color);
    const R = radius / 4;
    const X = (x - this.camera.x) / 4;
    const Y = (y - this.camera.y) / 4;
    this.lightCtx.globalAlpha = Math.min(1, Math.max(0, strength));
    this.lightCtx.drawImage(it.canvas, X - R, Y - R);
    this.lightCtx.globalAlpha = 1;
  }

  glowDot(x, y, radius, color = '#ffd890', alpha = 1) {
    let it = null;
    for (let i = 0; i < this._glowCache.length; i++) {
      const q = this._glowCache[i];
      if (q.radius === radius && q.color === color) { it = q; break; }
    }
    if (!it) {
      it = { radius, color, canvas: bakeRadial(color, radius, 0.2) };
      this._glowCache.push(it);
    }
    const R = radius / 4;
    const X = (x - this.camera.x) / 4;
    const Y = (y - this.camera.y) / 4;
    this.glowCtx.globalAlpha = Math.min(1, Math.max(0, alpha));
    this.glowCtx.drawImage(it.canvas, X - R, Y - R);
    this.glowCtx.globalAlpha = 1;
  }

  // ---- composite --------------------------------------------------------

  _ensureVignette() {
    if (this._vignette) return this._vignette;
    const { width: W, height: H } = this;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(W / 2, H * 0.46, H * 0.3, W / 2, H / 2, W * 0.64);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(4,4,12,0.72)');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    this._vignette = c;
    return c;
  }

  _composite() {
    const { viewCtx: v, width: W, height: H } = this;
    const lw = this.light.width, lh = this.light.height;

    // light map ceiling: x2 composite tops out at x1.68, so stacked lights never white out
    this.lightCtx.globalCompositeOperation = 'darken';
    this.lightCtx.fillStyle = 'rgb(214,214,214)';
    this.lightCtx.fillRect(0, 0, lw, lh);
    this.lightCtx.globalCompositeOperation = 'source-over';

    // lit = scene x light
    const lx = this.litCtx;
    lx.globalCompositeOperation = 'copy';
    lx.drawImage(this.scene, 0, 0);
    lx.globalCompositeOperation = 'multiply';
    lx.imageSmoothingEnabled = true;
    lx.drawImage(this.light, 0, 0, W, H);
    lx.imageSmoothingEnabled = false;

    v.globalCompositeOperation = 'copy';
    v.drawImage(this.lit, 0, 0);
    v.globalCompositeOperation = 'lighter';
    v.drawImage(this.lit, 0, 0);          // x2: 128 grey in the map = as painted

    // glow (soft upscale is the one allowed exception)
    v.imageSmoothingEnabled = true;
    v.drawImage(this.glow, 0, 0, W, H);

    // effects, unlit, whole pixels
    v.globalCompositeOperation = 'source-over';
    v.imageSmoothingEnabled = false;
    v.drawImage(this.fx, 0, 0);

    // mirror palette tint: multiply keeps the art's values, shifts its hue
    if (this.tintColor && this.tintAlpha > 0) {
      v.globalCompositeOperation = 'multiply';
      v.globalAlpha = this.tintAlpha;
      v.fillStyle = this.tintColor;
      v.fillRect(0, 0, W, H);
      v.globalAlpha = 1;
    }

    // screen flash, capped: a white veil would lift every outline
    if (this.flash > 0.004) {
      const i = Math.min(MAX_FLASH_STEPS - 1, Math.round((this.flash / 0.05) * (MAX_FLASH_STEPS - 1)));
      v.globalCompositeOperation = 'lighter';
      v.fillStyle = this._flashStrings[Math.max(0, i)];
      v.fillRect(0, 0, W, H);
    }

    if (this.vignetteStrength > 0) {
      v.globalCompositeOperation = 'source-over';
      v.globalAlpha = this.vignetteStrength;
      v.drawImage(this._ensureVignette(), 0, 0);
      v.globalAlpha = 1;
    }

    // HUD last, unlit
    v.globalCompositeOperation = 'source-over';
    v.imageSmoothingEnabled = false;
    v.drawImage(this.hud, 0, 0);
  }
}
