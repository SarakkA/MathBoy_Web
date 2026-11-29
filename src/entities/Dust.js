import { PLAYER_SPEED, DEPTH } from "../config/settings.js";

// Sbuffi di polvere sotto i piedi mentre si cammina: solo un feedback discreto del contatto
// col terreno. Uno sbuffo ogni STEP px percorsi, quindi piu' si va veloci piu' ce ne sono;
// sopra la velocita' normale (porta aperta x2, carte velocita' del Survivor, power-up online)
// diventano anche piu' grandi, piu' visibili e doppi.
const STEP = 11;          // px tra uno sbuffo e l'altro
const MIN_SPEED = 20;     // px/s: sotto, si considera fermo
const TELEPORT = 30;      // px in un fotogramma: rinascita o correzione del server, niente polvere
const COLOR = 0xf0ebe0;

export default class Dust {
  constructor(scene, player) {
    this.scene = scene;
    this.player = player;
    this.last = player.center;
    this.speed = 0;      // px/s, smussata
    this.dist = 0;       // px percorsi dall'ultimo sbuffo
    this.foot = 1;       // alterna piede sinistro e destro
  }

  update(dt) {
    const c = this.player.center;
    const dx = c.x - this.last.x;
    const dy = c.y - this.last.y;
    this.last = c;
    const d = Math.hypot(dx, dy);
    if (dt <= 0 || d > TELEPORT || this.player.isDead) {
      this.speed = 0;
      this.dist = 0;
      return;
    }
    this.speed += (d / dt - this.speed) * Math.min(1, dt * 10);
    if (this.speed < MIN_SPEED) { this.dist = 0; return; }
    this.dist += d;
    if (this.dist < STEP) return;
    this.dist -= STEP;
    if (this.dist > STEP) this.dist = 0; // dopo un salto lungo non recupera tutti gli sbuffi
    this.puff(c, dx / d, dy / d);
  }

  /** sbuffo ai piedi, un po' dietro rispetto alla direzione di marcia */
  puff(c, ux, uy) {
    const ratio = Math.min(2.5, this.speed / PLAYER_SPEED); // 1 = passo normale
    const fast = ratio >= 1.4;
    const feetY = this.player.hitbox.bottom - 1;
    this.foot = -this.foot;
    // perpendicolare alla marcia, per alternare i piedi
    const side = 2 * this.foot;
    const x = c.x - ux * 4 - uy * side;
    const y = feetY - uy * 2 + ux * side * 0.5;
    this.spawn(x, y, ux, uy, ratio);
    if (fast) this.spawn(x - ux * 5 + Phaser.Math.FloatBetween(-2, 2), y - uy * 5 + Phaser.Math.FloatBetween(-1, 1), ux, uy, ratio * 0.8);
  }

  spawn(x, y, ux, uy, ratio) {
    const k = Math.max(0, ratio - 1); // 0 al passo normale
    const r = 2.3 + 0.9 * k;
    const dot = this.scene.add.circle(x, y, r, COLOR, Math.min(0.55, 0.38 + 0.1 * k)).setDepth(DEPTH.shadow);
    this.scene.tweens.add({
      targets: dot,
      x: x - ux * (3 + 4 * k) + Phaser.Math.FloatBetween(-1.5, 1.5),
      y: y - uy * (3 + 4 * k) - 2 - 2 * k,   // si allontana all'indietro e sale un po'
      scale: { from: 0.8, to: 1.4 + 0.4 * k },
      alpha: 0,
      duration: 380 + 160 * k,
      ease: "Quad.Out",
      onComplete: () => dot.destroy(),
    });
  }
}
