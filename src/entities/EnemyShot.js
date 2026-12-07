import { shadedBall } from "../core/utils.js";

const RADIUS = 5;
const COLOR = 0x3a1046;     // viola scuro: non si confonde coi colpi blu e rossi del player
const WOBBLE_SPEED = 14;    // rad/s del molleggio
const WOBBLE = 0.18;        // quanto si schiaccia e si allunga

/** Colpo sparato da un'equazione (modalita' Specchio): va dritto verso dove stava il
 *  player quando e' partito, molleggiando (si schiaccia in larghezza mentre si allunga in
 *  altezza e viceversa). Stessa interfaccia di Bullet: update, rect, dead, destroy */
export default class EnemyShot {
  constructor(scene, x, y, targetX, targetY, speed) {
    this.x = x;
    this.y = y;
    this.radius = RADIUS;
    let dx = targetX - x;
    let dy = targetY - y;
    let len = Math.hypot(dx, dy);
    if (len === 0) { dx = 0; dy = 1; len = 1; }
    this.vx = (dx / len) * speed;
    this.vy = (dy / len) * speed;

    this.wobbleT = Math.random() * Math.PI * 2;
    this.ball = scene.add.image(x, y, shadedBall(scene, "enemy_shot", RADIUS, COLOR));
    const d = RADIUS * 2;
    this.rect = new Phaser.Geom.Rectangle(0, 0, d, d);
    this.dead = false;
    this.sync();
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.wobbleT += dt * WOBBLE_SPEED;
    const s = Math.sin(this.wobbleT) * WOBBLE;
    this.ball.setScale(1 + s, 1 - s);
    this.sync();
  }

  sync() {
    this.rect.x = this.x - this.radius;
    this.rect.y = this.y - this.radius;
    this.ball.setPosition(this.x, this.y).setDepth(this.y + 20);
  }

  destroy() {
    this.dead = true;
    this.ball.destroy();
  }
}
