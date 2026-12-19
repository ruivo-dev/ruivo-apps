import { buildTextures } from "../art.js";
import { buildHeroSprites, buildEnemySprites, buildBossSprites } from "../sprite-forge.js";
import { bus } from "../bus.js";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  create() {
    buildTextures(this);
    buildHeroSprites(this);
    buildEnemySprites(this);
    buildBossSprites(this);
    bus.emit("boot:ready");
  }
}
