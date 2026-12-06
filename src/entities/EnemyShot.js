import { shadedBall } from "../core/utils.js";

const RADIUS = 5;
const COLOR = 0x3a1046;     // viola scuro: non si confonde coi colpi blu e rossi del player
const RING = 0xff3c3c;

/** Colpo sparato da un'equazione (modalita' Specchio): va dritto verso dove stava il
 *  player quando e' partito. Stessa interfaccia di Bullet: update, rect, dead, destroy */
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

    this.pulseT = 0;
    this.ring = scene.add.circle(x, y, RADIUS + 2).setStrokeStyle(2, RING, 0.9);
    this.ball = scene.add.image(x, y, shadedBall(scene, "enemy_shot", RADIUS, COLOR));
    const d = RADIUS * 2;
    this.rect = new Phaser.Geom.Rectangle(0, 0, d, d);
    this.dead = false;
    this.sync();
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.pulseT += dt * 12;
    this.ring.setRadius(RADIUS + 2 + (Math.sin(this.pulseT) + 1));
    this.sync();
  }

  sync() {
    this.rect.x = this.x - this.radius;
    this.rect.y = this.y - this.radius;
    this.ring.setPosition(this.x, this.y).setDepth(this.y + 19.99);
    this.ball.setPosition(this.x, this.y).setDepth(this.y + 20);
  }

  destroy() {
    this.dead = true;
    this.ring.destroy();
    this.ball.destroy();
  }
}
