import { buildTextures } from "../art.js";
import { buildHeroSprites } from "../sprite-forge.js";
import { bus } from "../bus.js";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  create() {
    buildTextures(this);
    buildHeroSprites(this);
    bus.emit("boot:ready");
  }
}
