import { LOGICAL_WIDTH as W } from "../config/settings.js";
import { t } from "../core/i18n.js";
import { IS_ITCH, ONLINE } from "../config/edition.js";
import { shadedBall, shadowText } from "../core/utils.js";

/* Riquadro EXTRA del menu, a vetrina: la modalita' scelta e' una cartolina grande al centro
 * con la descrizione sotto, le altre si allontanano ai lati. Frecce (anche da tastiera).
 * Toccare una vicina la porta al centro, toccare quella al centro la avvia. */

// descrizione: chiave web.d.<id>
// online: "Work in progress" se il multiplayer e' spento
export const MODES = [
  { id: "survivor", label: "Survivor", scene: "Survivor" },
  { id: "mp", label: "MultiPlayer", scene: "MP", online: true },
  { id: "systems", label: "menu.btn.systems", scene: "Systems" },
  { id: "one_minute", label: "menu.btn.one_minute", scene: "OneMinute" },
  { id: "parametric", label: "menu.btn.literal", scene: "Parametric" },
  { id: "mirror", label: "web.mirror", scene: "Mirror" },
  { id: "training", label: "web.training", scene: "Training" },
  { id: "powers", label: "web.powers", scene: "PowersTower" },
  { id: "geometry", label: "web.geometry", scene: "Geometry" },
];

const isOff = (m) => Boolean(m.online) && !ONLINE;

const IDLE = 0x6464c8;
const HOVER = 0xc8c832;
const OFF = 0x505050;
const OFF_HOT = 0x828282;

// cartolina: mappa della modalita' e fascia col nome
const CARD_W = 120;
const CARD_H = 52;
const STRIP = 15;
const VISIBLE = 2.4;       // quante se ne vedono per lato (l'ultima sta svanendo)

// mappa, colore della pallina e simbolo di ogni modalita' ("heart" e "triangle" sono disegni)
const LOOK = {
  survivor: { map: "survivor_map", color: 0xd24646, sign: "heart" },
  mp: { map: "versus_map", color: 0xe08a2e, sign: "VS" },
  systems: { map: "Sistemi_map", color: 0x3c8cdc, sign: "xy" },
  one_minute: { map: "Freestyle_map", color: 0xc8a01e, sign: "60" },
  parametric: { map: "Letterale_map", color: 0x9650c8, sign: "ab" },
  mirror: { map: "Specchio_map", color: 0x28a0a0, sign: "<>" },
  training: { map: "Training_map", color: 0x50a03c, sign: "+1" },
  powers: { map: "Letterale_map", color: 0xc85096, sign: "x2" },
  geometry: { map: "Geometria_map", color: 0x5a6ec8, sign: "triangle" },
};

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

/** pezzo centrale della mappa, rimpicciolito della meta' */
function thumb(scene, map, w, h) {
  const key = `thumb_${map}`;
  if (!scene.textures.exists(key)) {
    const src = scene.textures.get(`map_${map}`).getSourceImage();
    const tex = scene.textures.createCanvas(key, w, h);
    tex.context.drawImage(src, (src.width - w * 2) / 2, (src.height - h * 2) / 2, w * 2, h * 2, 0, 0, w, h);
    tex.refresh();
  }
  return key;
}

const N = MODES.length;
/** distanza piu' corta girando in tondo: l'ultima modalita' e' accanto alla prima */
const around = (d) => { const r = ((d % N) + N) % N; return r > N / 2 ? r - N : r; };

export default class ExtraShowcase {
  /** y: centro delle cartoline. opts: { extraOpen, onPick(mode), onError(text) } */
  constructor(scene, y, { extraOpen, onPick, onError }) {
    this.scene = scene;
    this.y = y;
    this.extraOpen = extraOpen;
    this.onPick = onPick;
    this.onError = onError;
    this.sel = 0;
    this.pos = 0; // modalita' al centro: insegue sel, con la virgola mentre scorre
    this.root = scene.add.container(0, 0);
    this.cards = MODES.map((m, i) => this.makeCard(m, i));
    this.desc = shadowText(scene, W / 2, y + 39, "gold10", "", 0xe6e6f0).setOrigin(0.5, 0.5);
    this.arrows = [-1, 1].map((d) => new Arrow(scene, W / 2 + d * 250, y, d, () => this.turn(d)));
    this.showDesc();
    this.place();
  }

  isActive(m) { return this.extraOpen && !isOff(m); }

  makeCard(m, i) {
    const { scene } = this;
    const active = this.isActive(m);
    const box = scene.add.container(0, 0);
    const text = (x, y, font, str) => {
      const shadow = scene.add.bitmapText(x + 1, y + 1, font, str).setOrigin(0.5).setTint(0x191919);
      const main = scene.add.bitmapText(x, y, font, str).setOrigin(0.5);
      const fit = Math.min(1, (CARD_W - 4) / main.width);
      box.add([shadow.setScale(fit), main.setScale(fit)]);
    };
    const look = LOOK[m.id];
    const cy = -STRIP / 2; // centro della mappa, sopra la fascia col nome
    const frame = scene.add.rectangle(0, 0, CARD_W + 4, CARD_H + 4, IDLE);
    const map = scene.add.image(0, cy, thumb(scene, look.map, CARD_W, CARD_H - STRIP));
    if (!active) map.setTint(0x666666);
    const color = active ? look.color : 0x6e6e6e;
    box.add([
      scene.add.rectangle(3, 3, CARD_W + 4, CARD_H + 4, 0x000000, 90 / 255), frame, map,
      scene.add.image(0, cy, shadedBall(scene, `extra_ball_${color}`, 13, color)),
    ]);
    if (look.sign === "heart") {
      box.add(scene.add.image(0, cy, "heart").setDisplaySize(16, 16));
    } else if (look.sign === "triangle") {
      box.add(scene.add.graphics()
        .lineStyle(2, 0x191919).strokeTriangle(-6, cy + 7, 8, cy + 7, 1, cy - 6)
        .lineStyle(2, 0xffffff).strokeTriangle(-7, cy + 6, 7, cy + 6, 0, cy - 7));
    } else if (look.sign === "x2") {
      text(-3, cy + 1, "gold12", "x");
      text(5, cy - 4, "gold10", "2");
    } else text(0, cy, "gold12", look.sign);
    text(0, (CARD_H - STRIP) / 2 + 1, "gold12", t(m.label));
    this.root.add(box);
    return { mode: m, i, active, box, frame, far: 0, rect: new Phaser.Geom.Rectangle() };
  }

  turn(dir) { this.select(this.sel + dir); }

  select(i) {
    this.sel = (i + N) % N;
    this.scene.blip.play();
    this.showDesc();
  }

  showDesc() {
    const m = MODES[this.sel];
    // su itch il multiplayer e' in beta e i giocatori pochi: meglio dire di portare un amico
    const key = m.online && IS_ITCH ? `web.d.${m.id}_beta` : `web.d.${m.id}`;
    this.desc.setText(t(isOff(m) ? "web.wip" : key));
  }

  /** ogni cartolina al suo posto: piu' e' lontana dal centro, piu' e' piccola e trasparente */
  place() {
    for (const c of this.cards) {
      const d = around(c.i - this.pos);
      const far = Math.abs(d);
      const x = W / 2 + Math.sign(d) * (far < 1 ? far * 104 : 104 + (far - 1) * 72);
      const scale = Math.max(0.4, 1 - far * 0.23);
      const [w, h] = [(CARD_W + 4) * scale, (CARD_H + 4) * scale];
      const chosen = c.i === this.sel;
      c.far = far;
      c.box.setPosition(Math.round(x), this.y).setScale(scale).setVisible(far <= VISIBLE)
        .setAlpha(Phaser.Math.Clamp(1.25 - far * 0.35, 0, 1));
      c.frame.setFillStyle(c.active ? (chosen ? HOVER : IDLE) : (chosen ? OFF_HOT : OFF));
      c.rect.setTo(x - w / 2, this.y - h / 2, w, h);
    }
    // le piu' vicine al centro stanno davanti
    [...this.cards].sort((a, b) => b.far - a.far).forEach((c) => this.root.bringToTop(c.box));
  }

  handlePointer(p) {
    const a = this.arrows.find((x) => x.contains(p.x, p.y));
    if (a) { a.press(); return true; }
    const [c] = this.cards.filter((x) => x.far <= VISIBLE && x.rect.contains(p.x, p.y)).sort((x, y) => x.far - y.far);
    if (!c) return false;
    if (c.i !== this.sel) this.select(c.i);
    else if (c.active) this.onPick(c.mode);
    else this.onError(t(isOff(c.mode) ? "web.wip" : "web.locked_extra"));
    return true;
  }

  key(dir) { this.turn(dir); }

  update(dt, pointer, isTouch) {
    this.arrows.forEach((a) => a.update(dt, pointer, isTouch));
    const d = around(this.sel - this.pos);
    if (d === 0) return;
    this.pos = Math.abs(d) < 0.002 ? this.sel : this.pos + d * Math.min(1, dt * 9);
    this.place();
  }
}
