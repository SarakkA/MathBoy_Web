import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H, BLU, ROSSO } from "../config/settings.js";
import { shadedBall } from "../core/utils.js";

const MARGIN = 20;

/** Proiettili, simboli e sprite del gioco che vagano lenti e ruotano sullo sfondo
 *  (utils/floaters.py: crediti e schermata finale). */
export default class Floaters {
  constructor(scene, count = 14, depth = -1) {
    const makers = [
      ...[[1, BLU], [2, ROSSO], [3, BLU], [5, ROSSO]].map(([v, color]) => () => {
        const key = shadedBall(scene, color === BLU ? "ball_add" : "ball_sub", 7, color);
        return scene.add.container(0, 0, [
          scene.add.image(0, 0, key),
          scene.add.bitmapText(0, 0, "gold12", String(v)).setOrigin(0.5),
        ]);
      }),
      ...["+", "-", "×", "÷", "x"].map((s) => () => scene.add.bitmapText(0, 0, "gold12", s).setOrigin(0.5).setTint(0xb4bef0)),
      () => scene.add.image(0, 0, "upgrade_icons", 2),
      () => scene.add.image(0, 0, "upgrade_icons", 3),
      () => scene.add.image(0, 0, "coin", 0),
      () => scene.add.image(0, 0, "heart"),
    ];
    this.items = Array.from({ length: count }, () => {
      const dir = Math.random() * Math.PI * 2;
      const speed = Phaser.Math.FloatBetween(6, 18);
      return {
        obj: Phaser.Utils.Array.GetRandom(makers)().setAlpha(Phaser.Math.Between(50, 90) / 255).setDepth(depth),
        x: Math.random() * W,
        y: Math.random() * H,
        vx: Math.cos(dir) * speed,
        vy: Math.sin(dir) * speed,
        angle: Math.random() * 360,
        spin: (Math.random() < 0.5 ? -1 : 1) * Phaser.Math.FloatBetween(10, 25),
      };
    });
  }

  update(dt) {
    for (const f of this.items) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.angle = (f.angle + f.spin * dt) % 360;
      if (f.x < -MARGIN) f.x = W + MARGIN;
      if (f.x > W + MARGIN) f.x = -MARGIN;
      if (f.y < -MARGIN) f.y = H + MARGIN;
      if (f.y > H + MARGIN) f.y = -MARGIN;
      f.obj.setPosition(Math.round(f.x), Math.round(f.y)).setAngle(-f.angle);
    }
  }
}
