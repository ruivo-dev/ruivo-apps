import { buildTextures } from "../art.js";
import { buildHeroSprites, buildEnemySprites } from "../sprite-forge.js";
import { bus } from "../bus.js";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  create() {
    buildTextures(this);
    buildHeroSprites(this);
    buildEnemySprites(this);
    bus.emit("boot:ready");
  }
}
