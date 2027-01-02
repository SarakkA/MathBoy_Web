import Skeleton from "./Skeleton.js";

const WALK_SPEED = 42;        // px/s a cui l'animazione del passo e' giusta (Skeleton.js)

/** Scheletrino di Potenze e radici: lo stesso dello Specchio, ma non insegue nessuno. Cammina
 *  lungo il sentiero (lo sposta la scena, core/march.js) e in fondo da' un colpo alla torre. */
export default class Marcher extends Skeleton {
  constructor(scene, x, y, expr) {
    super(scene, x, y, expr);
    this.firstExpr = expr;
    this.walkSpeed = 0;
    this.striking = false;
    this.lift = 0;            // px: scritta alzata mentre si sorpassa
    this.text.setAlpha(1);
    this.play("walk");
    this.sync();
  }

  get textY() { return super.textY - Math.round(this.lift ?? 0); }

  /** fermo solo mentre incassa un colpo, attacca o esce da terra */
  get canWalk() { return this.state === "walk" || this.state === "idle"; }

  strike() {
    this.striking = true;
    this.face(0, -1);         // la porta della torre sta sopra
    this.play("attack");
  }

  /** torna all'inizio del sentiero uscendo da terra, con l'equazione di partenza */
  riseAgain() {
    this.striking = false;
    this.setExpr(this.firstExpr);
    this.text.setAlpha(0);
    this.play("rise");
  }

  think() {
    if (this.striking) {      // il colpo di spada e' finito
      this.scene.onTowerHit(this);
      return;
    }
    if (this.state !== "walk") this.play("walk");
  }

  /** va piano: anche il passo rallenta, o sembrerebbe camminare sul posto */
  update(dt) {
    const rate = this.state === "walk" ? Phaser.Math.Clamp(this.walkSpeed / WALK_SPEED, 0.45, 2) : 1;
    super.update(dt * rate, null, false);
  }
}

// assets/sprites/slime.png: 7 colonne x 13 righe da 32x32, righe disposte come lo scheletro
const SLIME = {
  sheet: "slime", cols: 7, feet: 22, head: 17,
  anims: {
    idle: { row: 0, frames: 4, time: 0.15 },
    walk: { row: 3, frames: 6, time: 0.1 },
    attack: { row: 6, frames: 7, time: 0.08 },
    hurt: { row: 9, frames: 3, time: 0.08 },
    death: { row: 12, frames: 5, time: 0.12, single: true },
    rise: { row: 12, frames: 5, time: 0.14, single: true, reverse: true },
  },
};

/** Slime: come lo scheletrino, ma saltella piu' in fretta e sorpassa */
export class SlimeMarcher extends Marcher {
  get look() { return SLIME; }
  get pace() { return 2.6; }  // volte la velocita' dell'ondata
}
