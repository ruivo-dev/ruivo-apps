import { buildTextures } from "../art.js";
import { bus } from "../bus.js";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  create() {
    buildTextures(this);
    bus.emit("boot:ready");
  }
}
