import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H } from "../config/settings.js";
import { SKINS } from "../config/skins.js";
import { t } from "../core/i18n.js";
import { getProfile, setPlayer, owns, buyItem, wearItem, wearing } from "../core/profile.js";
import { palettes, dressed, outfitIcon } from "../core/outfit.js";
import { MenuButton } from "./menuBackground.js";
import { Arrow } from "./extraMenus.js";

const D = 1800;
const BOX_W = 490;
const BOX_H = 256;
const LEFT = W / 2 - BOX_W / 2;
const TOP = H / 2 - BOX_H / 2;
// a sinistra il personaggio con addosso la skin scelta, a destra le caselle
const PX = LEFT + 78;
const FEET = TOP + 168;
const SCALE = 3;
const GRID_X = LEFT + 158;
const GRID_Y = TOP + 66;
const COLS = 4;
const CELL_W = 76;
const CELL_H = 66;
const GAP = 5;
const TABS = ["hair", "cloth", "special"];
const TURN = ["down", "right", "up", "left"]; // l'anteprima cammina e si gira
const TURN_TIME = 1.4;
const GOLD = 0xffd23f;

/** Mercato: si apre dal soldino del menu. Toccare una casella la prova sul personaggio,
 *  il bottone sotto compra (e indossa subito), indossa o toglie. */
export default class ShopPanel {
  constructor(scene, { onClose }) {
    this.scene = scene;
    this.onClose = onClose;
    this.objs = [];
    this.cells = [];
    this.tab = wearing().special ? "special" : "hair";
    this.time = 0;
    this.shown = getProfile().totalScore; // le monete scalano a vista dopo un acquisto

    this.add(scene.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0));
    this.box = new Phaser.Geom.Rectangle(LEFT, TOP, BOX_W, BOX_H);
    this.add(scene.add.rectangle(W / 2, H / 2, BOX_W, BOX_H, 0x1e1e37, 0.97).setStrokeStyle(2, 0xd2d2e6));
    this.text(LEFT + 78, TOP + 20, "gold16", t("web.shop"));
    this.coin = this.add(scene.add.sprite(LEFT + BOX_W - 20, TOP + 18, "coin", 0), 1);
    this.coins = this.text(LEFT + BOX_W - 32, TOP + 19, "gold12", "").setOrigin(1, 0.5);

    // palco dell'anteprima
    this.add(scene.add.rectangle(LEFT + 12, TOP + 38, 132, 146, 0x53a03b, 0.9).setOrigin(0).setStrokeStyle(1, 0x000000, 0.5));
    this.add(scene.add.ellipse(PX, FEET, 60, 16, 0x000000, 0.28), 1);
    this.hero = this.add(scene.add.sprite(PX, FEET, "player", 0).setScale(SCALE).setOrigin(0.5, 0), 2);
    this.arrows = [-1, 1].map((dir) => new Arrow(scene, PX + dir * 52, FEET - 40, dir, () => this.changeCharacter(dir), 7).setDepth(D + 3));
    this.name = this.text(PX, TOP + 196, "gold12", "");
    this.msg = this.text(GRID_X + (COLS * (CELL_W + GAP) - GAP) / 2, TOP + 214, "gold10", "");

    this.tabs = TABS.map((id, i) => {
      const b = new MenuButton(scene, GRID_X + i * 75, TOP + 38, 71, 20, t(`web.shop_${id}`), { font: "gold10" }).setDepth(D + 2);
      b.id = id;
      return b;
    });
    this.tabMark = this.add(scene.add.rectangle(0, TOP + 60, 71, 2, GOLD).setOrigin(0), 3);
    this.back = new MenuButton(scene, LEFT + BOX_W - 100, TOP + BOX_H - 32, 86, 22, t("web.back")).setDepth(D + 2);
    this.action = null;
    this.select(wearing()[this.tab]);
  }

  add(o, d = 0) {
    this.objs.push(o.setDepth(D + d));
    return o;
  }

  text(x, y, font, s) {
    return this.add(this.scene.add.bitmapText(x, y, font, s).setOrigin(0.5), 2);
  }

  /** null = i colori di sempre (nei completi: nessuna casella scelta) */
  select(id) {
    this.id = id || null;
    this.msg.setText("");
    this.rebuild();
  }

  /** quello che si avrebbe addosso indossando la casella id della scheda aperta */
  outfitWith(id) {
    if (this.tab === "special") return id ? { special: id } : { ...wearing(), special: null };
    return { ...wearing(), special: null, [this.tab]: id };
  }

  price(id = this.id) {
    return id ? palettes(this.scene)[this.tab][id].price : 0;
  }

  /** e' quello che si ha addosso adesso? (con un completo, capelli e vestito non si vedono) */
  isWorn(id) {
    const o = wearing();
    return this.tab === "special" ? Boolean(id) && o.special === id : !o.special && (o[this.tab] || null) === id;
  }

  rebuild() {
    const { scene } = this;
    const who = getProfile().skin;
    this.cells.forEach((c) => c.objs.forEach((o) => o.destroy()));
    const ids = Object.keys(palettes(scene)[this.tab]);
    if (this.tab !== "special") ids.unshift(null);
    this.cells = ids.map((id, i) => {
      const x = GRID_X + (i % COLS) * (CELL_W + GAP);
      const y = GRID_Y + Math.floor(i / COLS) * (CELL_H + GAP);
      const objs = [];
      const put = (o, d) => { objs.push(o.setDepth(D + d)); return o; };
      const chosen = id === this.id && (id || this.tab !== "special");
      const worn = this.isWorn(id);
      const owned = !id || owns(this.tab, id);
      const face = put(scene.add.rectangle(x, y, CELL_W, CELL_H, chosen ? 0x4a4a8c : 0x2c2c50).setOrigin(0)
        .setStrokeStyle(chosen ? 2 : 1, chosen ? GOLD : 0x6464a0), 1);
      // mezzo busto: 17..40 px del fotogramma, ingrandito 2 volte
      put(scene.add.image(x + CELL_W / 2, y + 2 - 34, outfitIcon(scene, who, this.outfitWith(id)))
        .setOrigin(0.5, 0).setScale(2).setCrop(8, 17, 32, 23), 2);
      const ty = y + CELL_H - 9;
      if (owned) {
        put(scene.add.bitmapText(x + CELL_W / 2, ty, "gold10", t(worn ? "web.shop_worn" : id ? "web.shop_owned" : "web.shop_free"))
          .setOrigin(0.5).setTint(worn ? GOLD : 0xa0e0a0), 2);
      } else {
        const price = put(scene.add.bitmapText(x + CELL_W / 2 + 7, ty, "gold10", String(this.price(id))).setOrigin(0.5)
          .setTint(getProfile().totalScore >= this.price(id) ? 0xffffff : 0xff8080), 2);
        put(scene.add.image(price.x - price.width / 2 - 8, ty - 1, "coin", 0).setScale(0.75), 2);
      }
      return { id, objs, face, chosen, rect: new Phaser.Geom.Rectangle(x, y, CELL_W, CELL_H) };
    });

    this.skin = dressed(scene, who, this.outfitWith(this.id));
    this.name.setText(this.id ? t(`web.c.${this.id}`) : t("web.shop_free"));
    this.tabMark.setX(this.tabs[TABS.indexOf(this.tab)].rect.x);
    this.buildAction();
  }

  buildAction() {
    this.action?.destroy();
    const owned = !this.id || owns(this.tab, this.id);
    const worn = this.isWorn(this.id);
    let label;
    let onClick;
    if (!owned) {
      label = t("web.shop_buy", { v: this.price() });
      onClick = () => this.buy();
    } else if (worn && this.id) {
      label = t("web.shop_remove");
      onClick = () => this.wear(null);
    } else {
      label = t("web.shop_wear");
      onClick = () => this.wear(this.id);
    }
    // gia' cosi' (colori di sempre): niente da fare
    const nothing = !this.id && (worn || this.tab === "special");
    this.action = new MenuButton(this.scene, PX - 55, TOP + BOX_H - 48, 110, 26, label, {
      active: !nothing && (owned || getProfile().totalScore >= this.price()), onClick,
    }).setDepth(D + 2).setVisible(!nothing);
  }

  buy() {
    const missing = this.price() - getProfile().totalScore;
    if (missing > 0) {
      this.scene.blip.play();
      this.msg.setText(t("web.shop_missing", { v: missing })).setTint(0xff8080);
      return;
    }
    buyItem(this.tab, this.id, this.price());
    this.scene.sound.play("coin_sfx", { volume: 0.4 });
    this.select(this.id);
    this.msg.setText(t("web.shop_bought")).setTint(GOLD);
    this.hop();
  }

  wear(id) {
    wearItem(this.tab, id);
    this.scene.blip.play();
    this.select(id);
    if (id) this.hop();
  }

  hop() {
    this.scene.tweens.killTweensOf(this);
    this.jump = 0;
    this.scene.tweens.add({ targets: this, jump: 14, duration: 130, yoyo: true, ease: "Quad.Out" });
  }

  changeCharacter(dir) {
    const profile = getProfile();
    setPlayer(profile.name, (profile.skin + dir + SKINS.length) % SKINS.length);
    this.scene.blip.play();
    this.rebuild();
  }

  handlePointer(p) {
    const hit = [...this.arrows, ...this.tabs, this.back, this.action].find((b) => b.contains(p.x, p.y));
    if (this.arrows.includes(hit)) hit.press();
    else if (this.tabs.includes(hit)) {
      this.scene.blip.play();
      this.tab = hit.id;
      this.select(wearing()[this.tab]);
    } else if (hit === this.back && hit) this.onClose();
    else if (hit) hit.onClick();
    else {
      const c = this.cells.find((x) => x.rect.contains(p.x, p.y));
      if (c) {
        this.scene.blip.play();
        this.select(c.id);
      } else if (!this.box.contains(p.x, p.y)) this.onClose();
    }
  }

  update(dt, pointer, isTouch) {
    this.time += dt;
    [...this.tabs, this.back, this.action, ...this.arrows].forEach((b) => b.update(dt, pointer, isTouch));
    for (const c of this.cells) {
      const hover = !isTouch && c.rect.contains(pointer.x, pointer.y);
      c.face.setFillStyle(c.chosen ? 0x4a4a8c : hover ? 0x3a3a6c : 0x2c2c50);
    }
    this.coin.setFrame(Math.floor(this.time / 0.12) % 6);
    const have = getProfile().totalScore;
    this.shown += (have - this.shown) * Math.min(1, dt * 8);
    if (Math.abs(have - this.shown) < 0.5) this.shown = have;
    this.coins.setText(String(Math.round(this.shown)));

    const dir = TURN[Math.floor(this.time / TURN_TIME) % TURN.length];
    const [texture, row, flip, count] = this.skin.anims[dir];
    if (this.hero.texture.key !== texture) this.hero.setTexture(texture);
    this.hero.setFrame(row * this.skin.cols + (Math.floor(this.time / this.skin.frameTime) % count)).setFlipX(flip);
    this.hero.setY(FEET - 43 * SCALE - (this.jump || 0));   // piedi a 43 px dal bordo alto
  }

  destroy() {
    this.scene.tweens.killTweensOf(this);
    this.objs.forEach((o) => o.destroy());
    this.cells.forEach((c) => c.objs.forEach((o) => o.destroy()));
    [...this.tabs, ...this.arrows, this.back, this.action].forEach((b) => b.destroy());
  }
}
