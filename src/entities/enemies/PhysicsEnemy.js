import MathEnemy from "./MathEnemy.js";

const YELLOW = 0xffe14a;   // la lettera da trovare
const GREEN = 0x6cf07a;    // formula risolta, su un riquadro scuro: il verde sul prato non si legge
const BADGE_GAP = 3;       // px tra l'etichetta e la formula

/** Formula della modalita' Fisica: la lettera da isolare e' gialla ovunque compaia, e sopra
 *  c'e' l'etichetta "m = ?" (il colore da solo non basta a chi e' daltonico o alla prima partita).
 *  Risolta, l'etichetta sparisce e la formula inversa diventa verde su un riquadro scuro. */
export default class PhysicsEnemy extends MathEnemy {
  constructor(scene, x, y, equation, opts = {}) {
    super(scene, x, y, equation, 2, opts);
    const label = scene.add.bitmapText(0, 0, "trebuc12", `${equation.target} = ?`).setOrigin(0.5).setTint(YELLOW);
    const w = Math.ceil(label.width) + 10;
    const h = 15;
    this.badgeH = h;
    const bg = scene.add.graphics()
      .fillStyle(0x1e1e32, 0.9).fillRoundedRect(-w / 2, -h / 2, w, h, 4)
      .lineStyle(1, YELLOW, 0.7).strokeRoundedRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1, 4);
    this.badge = scene.add.container(0, 0, [bg, label]);
    this.place();
  }

  refresh() {
    this.text.setValue(this.expr, { highlight: YELLOW, highlightShadow: true });
    this.place();
  }

  place() {
    super.place();
    // la prima volta arriva dal costruttore di MathEnemy, quando l'etichetta non c'e' ancora
    this.badge?.setPosition(Math.round(this.x), Math.round(this.y - this.text.textH / 2 - BADGE_GAP - this.badgeH / 2))
      .setDepth(this.y);
  }

  takeValue(value, op) {
    super.takeValue(value, op);
    if (!this.solved) return;
    this.badge.setVisible(false);
    this.shadow.setVisible(false);
    this.text.setColor(GREEN);
    const w = Math.ceil(this.text.textW) + 14;
    const h = Math.ceil(this.text.textH) + 10;
    this.panel = this.scene.add.graphics()
      .fillStyle(0x1e1e32, 0.9).fillRoundedRect(-w / 2, -h / 2, w, h, 4)
      .lineStyle(1, GREEN, 0.7).strokeRoundedRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1, 4)
      .setPosition(Math.round(this.x), Math.round(this.y)).setDepth(this.y - 0.1);
  }

  /** risolta resta ben leggibile per un secondo, poi svanisce: e' la formula da imparare */
  update(dt) {
    super.update(dt);
    if (this.solveTimer === null || this.dead) return;
    const alpha = Math.min(1, Math.max(0.2, this.solveTimer));
    this.text.setAlpha(alpha);
    this.panel.setAlpha(alpha);
  }

  destroy() {
    super.destroy();
    this.badge.destroy();
    this.panel?.destroy();
  }
}
