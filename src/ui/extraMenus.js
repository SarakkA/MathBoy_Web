import { LOGICAL_WIDTH as W } from "../config/settings.js";
import { t } from "../core/i18n.js";
import { ONLINE } from "../config/edition.js";
import { MenuButton } from "./menuBackground.js";

/* Riquadro EXTRA del menu: una modalita' alla volta, grande al centro con la descrizione,
 * la precedente e la successiva piccole e spente ai lati, frecce (anche da tastiera).
 * Toccare una vicina scorre, toccare quella al centro la avvia. */

// descrizione: chiave web.d.<id>
// online: spenta ("Work in progress") nella versione itch; proto: li' non compare proprio
export const MODES = [
  { id: "survivor", label: "Survivor", scene: "Survivor" },
  { id: "mp", label: "MultiPlayer", scene: "MP", online: true },
  { id: "systems", label: "menu.btn.systems", scene: "Systems" },
  { id: "one_minute", label: "menu.btn.one_minute", scene: "OneMinute" },
  { id: "parametric", label: "menu.btn.literal", scene: "Parametric" },
  { id: "mirror", label: "web.mirror", scene: "Mirror" },
  { id: "training", label: "web.training", scene: "Training" },
  { id: "powers", label: "web.powers", scene: "Powers", proto: true },
  { id: "geometry", label: "web.geometry", scene: "Geometry", proto: true },
].filter((m) => ONLINE || !m.proto);

const isOff = (m) => Boolean(m.online) && !ONLINE;

const IDLE = 0x6464c8;
const HOVER = 0xc8c832;
const BIG_W = 156;
const SIDE_W = 104;
const GAP = 14;

/** freccia a triangolo con ombra; si accende al passaggio del mouse.
 *  dir: -1 sinistra, 1 destra; con vertical -1 su, 1 giu' */
export class Arrow {
  constructor(scene, cx, cy, dir, onClick, size = 11, vertical = false) {
    this.vertical = vertical;
    this.scene = scene;
    this.cx = cx;
    this.cy = cy;
    this.dir = dir;
    this.size = size;
    this.onClick = onClick;
    this.rect = new Phaser.Geom.Rectangle(cx - 14, cy - 16, 28, 32);
    this.g = scene.add.graphics();
    this.hover = false;
    this.push = 0;
    this.draw();
  }

  draw() {
    const s = this.size;
    // punti della freccia: a = lungo la direzione, b = di traverso
    const at = (a, b) => (this.vertical ? [this.cx + b, this.cy + a] : [this.cx + a, this.cy + b]);
    const d = this.dir;
    const points = [at(d * (this.push + s), 0), at(d * (this.push - s * 0.7), -s), at(d * (this.push - s * 0.7), s)];
    const tri = (ox, oy, color, alpha) => {
      this.g.fillStyle(color, alpha).fillTriangle(...points.flatMap(([x, y]) => [x + ox, y + oy]));
    };
    this.g.clear();
    tri(2, 2, 0x000000, 90 / 255);
    tri(0, 0, this.hover ? HOVER : IDLE, 1);
  }

  contains(px, py) {
    return Phaser.Geom.Rectangle.Contains(this.rect, px, py);
  }

  setDepth(d) { this.g.setDepth(d); return this; }
  destroy() { this.g.destroy(); }

  /** click: piccolo scatto nella direzione della freccia */
  press() {
    this.onClick();
    this.scene.tweens.addCounter({
      from: 4, to: 0, duration: 160, ease: "Quad.Out",
      onUpdate: (tw) => { if (this.g.active) { this.push = tw.getValue(); this.draw(); } },
    });
  }

  update(dt, pointer, isTouch) {
    const h = !isTouch && this.contains(pointer.x, pointer.y);
    if (h !== this.hover) { this.hover = h; this.draw(); }
  }
}

export default class ExtraCarousel {
  /** opts: { extraOpen, onPick(mode), onError(text) } */
  constructor(scene, y, { extraOpen, onPick, onError }) {
    this.scene = scene;
    this.y = y;
    this.extraOpen = extraOpen;
    this.onPick = onPick;
    this.onError = onError;
    this.i = 0;
    this.buttons = [];
    const desc = (d, color) => scene.add.bitmapText(W / 2 + d, y + 44 + d, "gold10", "").setOrigin(0.5).setTint(color);
    this.descShadow = desc(1, 0x191919);
    this.desc = desc(0, 0xe6e6f0);
    this.count = scene.add.bitmapText(W / 2 + BIG_W / 2 + GAP + SIDE_W / 2, y + 44, "gold10", "").setOrigin(0.5).setTint(0x9a9ab4);
    const reach = BIG_W / 2 + GAP + SIDE_W + 18;
    this.arrows = [
      new Arrow(scene, W / 2 - reach, y + 16, -1, () => this.turn(-1)),
      new Arrow(scene, W / 2 + reach, y + 16, 1, () => this.turn(1)),
    ];
    this.show(0);
  }

  modeButton(m, x, y, w, h, font) {
    const btn = new MenuButton(this.scene, x, y, w, h, t(m.label), { active: this.extraOpen && !isOff(m), font });
    btn.mode = m;
    return btn;
  }

  turn(dir) {
    this.i = (this.i + dir + MODES.length) % MODES.length;
    this.scene.blip.play();
    this.show(dir);
  }

  show(dir) {
    this.buttons.forEach((b) => b.destroy());
    const n = MODES.length;
    const at = (k) => MODES[(this.i + k + n) % n];
    const big = this.modeButton(at(0), W / 2 - BIG_W / 2, this.y, BIG_W, 34, "gold16");
    const left = this.modeButton(at(-1), W / 2 - BIG_W / 2 - GAP - SIDE_W, this.y + 7, SIDE_W, 22, "gold10");
    const right = this.modeButton(at(1), W / 2 + BIG_W / 2 + GAP, this.y + 7, SIDE_W, 22, "gold10");
    left.side = -1;
    right.side = 1;
    const buttons = [left, right, big];
    this.buttons = buttons;
    // i bottoni entrano scivolando dalla parte della freccia; le vicine restano spente
    const base = buttons.map((b) => b.rect.x);
    const place = (k) => buttons.forEach((b, j) => {
      if (b.text.active) b.moveTo(base[j] + dir * 24 * k, b.rect.y).setAlpha((1 - k) * (b.side ? 0.6 : 1));
    });
    place(dir ? 1 : 0);
    if (dir) this.scene.tweens.addCounter({ from: 1, to: 0, duration: 180, ease: "Quad.Out", onUpdate: (tw) => place(tw.getValue()) });
    const d = isOff(at(0)) ? t("web.wip") : t(`web.d.${at(0).id}`);
    this.desc.setText(d);
    this.descShadow.setText(d);
    this.count.setText(`${this.i + 1}/${n}`);
  }

  handlePointer(p) {
    const a = this.arrows.find((x) => x.contains(p.x, p.y));
    if (a) { a.press(); return true; }
    const b = this.buttons.find((x) => x.contains(p.x, p.y));
    if (!b) return false;
    if (b.side) this.turn(b.side);
    else if (b.active) this.onPick(b.mode);
    else this.onError(t(isOff(b.mode) ? "web.wip" : "web.locked_extra"));
    return true;
  }

  key(dir) { this.turn(dir); }

  update(dt, pointer, isTouch) {
    this.buttons.forEach((b) => b.update(dt, pointer, isTouch));
    this.arrows.forEach((a) => a.update(dt, pointer, isTouch));
  }
}
