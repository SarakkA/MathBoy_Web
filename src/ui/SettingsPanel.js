import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H } from "../config/settings.js";
import { t, LANGS, getLanguage } from "../core/i18n.js";
import { getVolume, setVolume, VOLUME_STEPS } from "../core/audio.js";
import { MenuButton } from "./menuBackground.js";
import { Arrow } from "./extraMenus.js";

const D = 1800;
const BOX_W = 280;
const BOX_H = 150;
const TOP = H / 2 - BOX_H / 2;
const LEFT = W / 2 - BOX_W / 2;
const CX = W / 2 - 20;          // inizio dei comandi (a sinistra ci sono le etichette)
const LANG_Y = TOP + 56;
const VOL_Y = TOP + 90;
const SEG_W = 5;
const SEG_GAP = 1;

/** ingranaggio pixel art 18x18 (texture "gear"), disegnato una volta sola */
export function makeGearTexture(scene) {
  if (scene.textures.exists("gear")) return;
  const S = 18;
  const c = S / 2;
  const q = Math.PI / 4;           // 8 denti
  const solid = (x, y) => {
    const dx = x + 0.5 - c;
    const dy = y + 0.5 - c;
    const r = Math.hypot(dx, dy);
    if (r < 2.4) return false;      // foro
    const m = ((Math.atan2(dy, dx) % q) + q) % q;
    const tooth = Math.min(m, q - m) < 0.26 && r < 7.6;
    return r < 5.6 || tooth;
  };
  const tex = scene.textures.createCanvas("gear", S, S);
  const ctx = tex.getContext();
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let color = null;
      if (solid(x, y)) color = y < c - 1 ? "#ececf4" : y < c + 2 ? "#cfcfe0" : "#a6a6c0";
      else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => solid(x + a, y + b))) color = "#191919";
      if (color) { ctx.fillStyle = color; ctx.fillRect(x, y, 1, 1); }
    }
  }
  tex.refresh();
}

/** riquadro Impostazioni: lingua e volume. onLanguage(code) deve ricaricare la scena
 *  (i testi cambiano solo ricreandola), onClose() lo toglie */
export default class SettingsPanel {
  constructor(scene, { onLanguage, onClose }) {
    this.scene = scene;
    this.onLanguage = onLanguage;
    this.onClose = onClose;
    const add = (o, d = 0) => { o.setDepth(D + d); this.objs.push(o); return o; };
    this.objs = [];
    add(scene.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0));
    this.box = new Phaser.Geom.Rectangle(LEFT, TOP, BOX_W, BOX_H);
    add(scene.add.rectangle(W / 2, H / 2, BOX_W, BOX_H, 0x1e1e37, 0.96).setStrokeStyle(2, 0xd2d2e6));
    add(scene.add.bitmapText(W / 2, TOP + 20, "gold16", t("web.settings")).setOrigin(0.5), 1);
    const label = (y, key) => add(scene.add.bitmapText(LEFT + 22, y, "gold12", t(key)).setOrigin(0, 0.5), 1);
    label(LANG_Y, "web.language");
    label(VOL_Y, "web.volume");

    // lingua: bandiera e sigla tra due frecce
    this.flag = add(scene.add.image(CX + 44, LANG_Y, `flag_${getLanguage()}`).setOrigin(0.5), 1);
    add(scene.add.bitmapText(CX + 62, LANG_Y, "gold12", getLanguage().toUpperCase()).setOrigin(0, 0.5), 1);
    // volume: barra a gradini tra due frecce, percentuale a destra
    this.bar = add(scene.add.graphics(), 1);
    this.pct = add(scene.add.bitmapText(CX + 118, VOL_Y, "gold12", "").setOrigin(0, 0.5), 1);
    this.segX = CX + 14;
    this.barRect = new Phaser.Geom.Rectangle(this.segX - 4, VOL_Y - 10, VOLUME_STEPS * (SEG_W + SEG_GAP) + 8, 20);
    this.arrows = [
      new Arrow(scene, CX, LANG_Y, -1, () => this.changeLanguage(-1), 7),
      new Arrow(scene, CX + 100, LANG_Y, 1, () => this.changeLanguage(1), 7),
      new Arrow(scene, CX, VOL_Y, -1, () => this.changeVolume(-1), 7),
      new Arrow(scene, CX + 100, VOL_Y, 1, () => this.changeVolume(1), 7),
    ].map((a) => a.setDepth(D + 2));
    this.back = new MenuButton(scene, W / 2 - 50, TOP + BOX_H - 36, 100, 24, t("web.back")).setDepth(D + 2);
    this.drawVolume();
  }

  drawVolume() {
    const level = Math.round(getVolume() * VOLUME_STEPS);
    const g = this.bar.clear();
    for (let i = 0; i < VOLUME_STEPS; i++) {
      const h = 4 + i;                       // gradini che salgono
      const x = this.segX + i * (SEG_W + SEG_GAP);
      const y = VOL_Y + 7 - h;
      g.fillStyle(0x000000, 90 / 255).fillRect(x + 1, y + 1, SEG_W, h);
      g.fillStyle(i < level ? 0xffd23f : 0x505064, 1).fillRect(x, y, SEG_W, h);
    }
    this.pct.setText(level === 0 ? t("web.muted") : `${level * 10}%`);
  }

  changeLanguage(dir) {
    const next = LANGS[(LANGS.indexOf(getLanguage()) + dir + LANGS.length) % LANGS.length];
    this.onLanguage(next);
  }

  changeVolume(dir) {
    setVolume(this.scene.game, getVolume() + dir / VOLUME_STEPS);
    this.feedback();
  }

  /** il blip al nuovo volume fa sentire subito quanto e' forte */
  feedback() {
    this.drawVolume();
    this.scene.blip.play();
  }

  handlePointer(p) {
    const a = this.arrows.find((x) => x.contains(p.x, p.y));
    if (a) { a.press(); return; }
    if (Phaser.Geom.Rectangle.Contains(this.barRect, p.x, p.y)) {
      const i = Math.floor((p.x - this.segX) / (SEG_W + SEG_GAP));
      setVolume(this.scene.game, Math.min(VOLUME_STEPS, Math.max(0, i + 1)) / VOLUME_STEPS);
      this.feedback();
      return;
    }
    // Indietro, o un tocco fuori dal riquadro, chiude
    if (this.back.contains(p.x, p.y) || !Phaser.Geom.Rectangle.Contains(this.box, p.x, p.y)) this.onClose();
  }

  update(dt, pointer, isTouch) {
    this.back.update(dt, pointer, isTouch);
    this.arrows.forEach((a) => a.update(dt, pointer, isTouch));
  }

  destroy() {
    this.objs.forEach((o) => o.destroy());
    this.arrows.forEach((a) => a.destroy());
    this.back.destroy();
  }
}
