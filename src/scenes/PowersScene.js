import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H, DEPTH, Op } from "../config/settings.js";
import { t } from "../core/i18n.js";
import { shadowText } from "../core/utils.js";
import { newPowersRun } from "../core/run.js";
import { getProfile } from "../core/profile.js";
import { powerTokens } from "../math/tokens.js";
import MathText from "../ui/mathText.js";
import BaseLevelScene from "./BaseLevelScene.js";

const MAP = "Potenze_map";       // una schermata sola (tools/make_powers_map.py)
const REFUSED = 0xff7a6a;

/** Base di Potenze e radici (solo web; la modalita' e' PowersTowerScene): mappa, sparo a due
 *  cariche, + poi × poi potenza, - poi ÷ poi radice (BaseLevelScene.canPower), e scritte dei
 *  colpi disegnate come formule. I nemici li mette la sottoclasse. */
export default class PowersScene extends BaseLevelScene {
  constructor(key) {
    super(key);
  }

  init() {
    this.run = newPowersRun(getProfile().skin);
  }

  create() {
    const L = this.createMap(MAP);
    this.mapData = L;
    // muri invisibili: sopra e sotto si resta nella schermata
    for (const y of [-20, H]) {
      const wall = new Phaser.Geom.Rectangle(0, y, this.mapW, 20);
      this.obstacles.push(wall);
      this.playerObstacles.push(wall);
    }
    this.createCommon(L, {
      hud: { coins: false },
      handlers: { onRestart: () => this.again(), onInteract: () => this.interact() },
    });

    this.createEnemies();
    this.hint = shadowText(this, W / 2, 10, "gold12", t("web.powers_hint")).setOrigin(0.5, 0)
      .setScrollFactor(0).setDepth(DEPTH.hud);
  }

  /** per la sottoclasse */
  createEnemies() {}
  updateEnemies(dt) {}
  interact() {}
  again() { this.scene.restart(); }
  get wantsInteract() { return false; }

  applyContactDamage() {}

  /** il colpo che vola via dal nemico: x² e ³√x si disegnano come formule */
  floatingText(pos, text, color, font) {
    const op = text[0];
    if (op !== Op.POW && op !== Op.ROOT) {
      super.floatingText(pos, text, color, font);
      return;
    }
    const n = Number(text.slice(1));
    const ft = new MathText(this, pos.x, pos.y, { color }).setDepth(DEPTH.worldFx)
      .setValue({ toTokens: () => powerTokens(op === Op.POW, n) });
    this.tweens.add({ targets: ft, y: pos.y - 14, alpha: 0, duration: 700, onComplete: () => ft.destroy() });
  }

  /** colpo senza effetto: si dice perche' */
  onBulletHit(bullet, enemy) {
    const note = enemy.expr.note;
    if (note) this.floatingText({ x: enemy.x, y: enemy.y - 24 }, t(`web.${note}`), REFUSED);
  }

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.hud.update(dt, this.input.activePointer);
    if (this.gameState !== "play") return;
    this.elapsed += dt;
    const c = this.player.center;
    this.player.update(dt, this.controls.getMove(), this.controls.getAim(c), this.playerObstacles);
    this.controls.update(this.wantsInteract);
    this.updateCharge(dt);
    this.updateBullets(dt);
    this.updateEnemies(dt);
    this.drawAimDots();
  }
}
