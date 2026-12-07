import { TRANSITIONS, pickTransition, COVER_COLOR } from "../ui/transitions.js";

const COVER_MS = 450;   // la schermata vecchia si copre
const HOLD_MS = 80;     // tutto coperto: intanto parte la scena nuova
const REVEAL_MS = 450;  // la schermata nuova si scopre

/** Transizioni tra le schermate (ui/transitions.js): scena sempre attiva, ultima della lista,
 *  quindi disegnata sopra tutte le altre. Non ha oggetti interattivi: i tocchi passano sotto.
 *  play(action): copre lo schermo con una transizione a caso, esegue action (che cambia
 *  scena), poi scopre la scena nuova con la stessa transizione al contrario. */
export default class TransitionScene extends Phaser.Scene {
  constructor() {
    super({ key: "Transition", active: true });
  }

  create() {
    this.g = this.add.graphics();
    this.phase = "idle";  // idle | cover | hold | reveal
    this.p = 0;           // quanto e' coperto lo schermo, 0..1
    this.draw = null;
    this.tween = null;
    this.holdTimer = null;
  }

  render(p) {
    this.p = p;
    this.g.clear();
    if (p <= 0 || !this.draw) return;
    this.g.fillStyle(COVER_COLOR, 1);
    this.draw(this.g, p);
  }

  /** false se sta gia' coprendo (il cambio di scena chiesto prima non e' ancora avvenuto).
   *  Mentre la scena nuova si scopre invece si riparte a coprire da dove si e' arrivati */
  play(action) {
    if (this.phase === "cover") return false;
    this.tween?.remove();
    this.holdTimer?.remove();
    this.scene.bringToTop();
    // da schermo libero una transizione nuova; a meta' scoperta si continua con la stessa
    if (this.phase === "idle" || !this.draw) this.draw = TRANSITIONS[pickTransition()].make();
    this.phase = "cover";
    const from = this.p;
    this.tween = this.tweens.addCounter({
      from, to: 1, duration: Math.max(1, COVER_MS * (1 - from)),
      onUpdate: (tw) => this.render(tw.getValue()),
      onComplete: () => {
        this.render(1);
        this.phase = "hold";
        action();
        this.holdTimer = this.time.delayedCall(HOLD_MS, () => this.reveal());
      },
    });
    return true;
  }

  reveal() {
    this.phase = "reveal";
    this.scene.bringToTop(); // una scena lanciata nel frattempo non deve finire sopra
    this.tween = this.tweens.addCounter({
      from: 1, to: 0, duration: REVEAL_MS,
      onUpdate: (tw) => this.render(tw.getValue()),
      onComplete: () => {
        this.render(0);
        this.phase = "idle";
        this.draw = null;
      },
    });
  }
}
