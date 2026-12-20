import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H, DEPTH, Op } from "../config/settings.js";
import { t } from "../core/i18n.js";
import { shadowText } from "../core/utils.js";
import { newPowersRun } from "../core/run.js";
import { getProfile } from "../core/profile.js";
import { generatePowers, POWER_KINDS } from "../math/powers.js";
import { powerTokens } from "../math/tokens.js";
import MathText from "../ui/mathText.js";
import MathEnemy from "../entities/enemies/MathEnemy.js";
import BaseLevelScene from "./BaseLevelScene.js";

// la mappa del Parametrico, senza ostacoli: se ne usa una schermata sola
const MAP = "Letterale_map";
const TOP = 140;                  // px: dove comincia la schermata nella mappa
const PLAYER = { x: 322, y: TOP + 185 };
// un tipo di equazione per postazione (powers.js): x² = 49, √x = 5, 2x³ + 1 = 17, 3√x - 1 = 8
const HOMES = [
  { x: 185, y: TOP + 95 }, { x: 460, y: TOP + 95 },
  { x: 185, y: TOP + 265 }, { x: 460, y: TOP + 265 },
].map((p, i) => ({ ...p, kind: POWER_KINDS[i] }));
const RESPAWN_MS = 900;
const GAINED = 0xffd700;
const REFUSED = 0xff7a6a;

/** Modalita' di prova Potenze e radici (solo web), per vedere come si risolvono le equazioni:
 *  quattro nemici fermi, niente tempo, danni, monete o classifica. Un nemico risolto torna
 *  con un'equazione nuova dello stesso tipo. Sparo a due cariche: + poi × poi potenza,
 *  - poi ÷ poi radice (BaseLevelScene.canPower). Si esce dal menu di pausa. */
export default class PowersScene extends BaseLevelScene {
  constructor() {
    super("Powers");
  }

  init() {
    this.run = newPowersRun(getProfile().skin);
  }

  create() {
    const L = this.createMap(MAP);
    // muri invisibili: sopra e sotto si resta nella schermata
    for (const y of [TOP - 20, TOP + H]) {
      const wall = new Phaser.Geom.Rectangle(0, y, this.mapW, 20);
      this.obstacles.push(wall);
      this.playerObstacles.push(wall);
    }
    this.createCommon({ ...L, player: PLAYER }, { hud: { coins: false } });
    this.cameras.main.setBounds(0, TOP, W, H);

    for (const home of HOMES) this.spawn(home);
    shadowText(this, W / 2, 10, "gold12", t("web.powers_hint")).setOrigin(0.5, 0)
      .setScrollFactor(0).setDepth(DEPTH.hud);
  }

  spawn(home) {
    const e = new MathEnemy(this, home.x, home.y, generatePowers(home.kind), 2);
    e.startExpr = null;   // niente precisione: bulletCost.js non conosce potenze e radici
    e.home = home;
    this.tweens.add({ targets: e.text, alpha: { from: 0, to: 1 }, duration: 300 });
    this.enemies.push(e);
  }

  onEnemySolved(enemy) {
    this.debrisFx.explode(8, enemy.x, enemy.y);
    this.floatingText({ x: enemy.x, y: enemy.y - 12 }, "+1", GAINED);
    this.time.delayedCall(RESPAWN_MS, () => this.spawn(enemy.home));
  }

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
    this.elapsed += dt;
    const c = this.player.center;
    this.player.update(dt, this.controls.getMove(), this.controls.getAim(c), this.playerObstacles);
    this.controls.update(false);
    this.updateCharge(dt);
    this.updateBullets(dt);
    for (const e of this.enemies) e.update(dt);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.drawAimDots();
  }
}
