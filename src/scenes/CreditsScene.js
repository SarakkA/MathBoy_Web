import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H } from "../config/settings.js";
import { IS_ITCH } from "../config/edition.js";
import { t } from "../core/i18n.js";
import { shadowText } from "../core/utils.js";
import { MenuButton } from "../ui/menuBackground.js";
import Floaters from "../ui/floaters.js";
import { changeScene } from "../ui/transitions.js";

const TITLE_FADE = 0.4;
const LINE_DELAY = 0.12;
const LINE_FADE = 0.3;

/** Riconoscimenti (credits_state.py): righe che compaiono una alla volta
 *  su uno sfondo con oggetti del gioco che fluttuano piano (utils/floaters.py). */
export default class CreditsScene extends Phaser.Scene {
  constructor() {
    super("Credits");
  }

  create() {
    this.cameras.main.setBackgroundColor("#1e1e32");
    this.input.setDefaultCursor("default");
    this.isTouch = this.registry.get("inputMode") === "touch";
    this.animT = 0;
    this.leaving = false;

    this.floaters = new Floaters(this);

    this.title = shadowText(this, W / 2, 30, "gold12", "CREDITS").setOrigin(0.5).setAlpha(0);

    // [testo, intestazione?]
    const credits = [
      [t("credits.dev"), true],
      ["Tommaso Saracchini", false],
      [t("credits.music"), true],
      // JDSherbert chiede di essere citato (tools/make_music.py: quali brani sono di chi)
      ...(IS_ITCH ? [
        ["Music by JDSherbert - jdsherbert.itch.io", false],
        ["Music by HydroGene - hydrogene.itch.io", false],
      ] : [
        [t("credits.music_menu"), false],
        [t("credits.music_worlds"), false],
      ]),
      [t("credits.graphics"), true],
      [t("credits.gfx_characters"), false],
      [t("credits.gfx_tileset"), false],
      [t("credits.thanks"), true],
      [t("credits.testers"), false],
    ];
    let y = 60;
    this.lines = credits.map(([text, header]) => {
      if (header) y += 6; // spazio prima di ogni sezione
      const obj = header
        ? this.add.bitmapText(W / 2, y, "gold12", text).setTint(0xffc800)
        : this.add.bitmapText(W / 2, y, "gold10", text);
      obj.setOrigin(0.5).setAlpha(0);
      const line = { obj, y };
      y += header ? 16 : 12;
      return line;
    });

    this.menuBtn = new MenuButton(this, W / 2 - 50, H - 45, 100, 30, "menu", { onClick: () => this.leave() });
    this.blip = this.sound.add("blip_sfx", { volume: 0.25 });
    this.input.on("pointerdown", (p) => {
      this.isTouch = p.wasTouch;
      if (this.menuBtn.contains(p.x, p.y)) this.menuBtn.onClick();
    });
    this.input.keyboard.on("keydown-ESC", () => this.leave());
  }

  leave() {
    if (this.leaving) return;
    this.leaving = true;
    this.blip.play();
    changeScene(this, "Menu");
  }

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.animT += dt;

    this.floaters.update(dt);

    this.title.setAlpha(Math.min(1, this.animT / TITLE_FADE));
    this.lines.forEach((line, i) => {
      const k = Math.min(1, Math.max(0, (this.animT - TITLE_FADE - i * LINE_DELAY) / LINE_FADE));
      line.obj.setAlpha(k).setY(Math.round(line.y + (1 - k) * 8)); // sale leggermente mentre appare
    });

    this.menuBtn.update(dt, this.input.activePointer, this.isTouch);
  }
}
