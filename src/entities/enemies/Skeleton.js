import { DEPTH } from "../../config/settings.js";
import MathText from "../../ui/mathText.js";

// assets/sprites/skeleton.png: 6 colonne x 13 righe da 48x48, stesso pacchetto del player.
// Per ogni animazione tre righe: giu', destra (a sinistra si specchia), su
const COLS = 6;
const ANIMS = {
  idle: { row: 0, frames: 6, time: 0.12 },
  walk: { row: 3, frames: 6, time: 0.1 },
  attack: { row: 6, frames: 6, time: 0.08 },
  hurt: { row: 9, frames: 3, time: 0.08 },
  death: { row: 12, frames: 5, time: 0.12, single: true },
  rise: { row: 12, frames: 5, time: 0.14, single: true, reverse: true }, // la morte al contrario
};
const DIR_ROW = { down: 0, right: 1, left: 1, up: 2 };
// feet: px dal bordo alto del frame ai piedi; head: px dai piedi alla cima della testa
const LOOK = { sheet: "skeleton", cols: COLS, feet: 40, head: 19, anims: ANIMS };

const SPEED = 42;             // px/s, il player ne fa 80
const ATTACK_RANGE = 15;      // px tra i piedi per cominciare l'attacco
const HIT_RANGE = 22;         // ...e per colpire davvero (frame HIT_FRAME)
const HIT_FRAME = 3;
const DAMAGE = 100;
const ATTACK_COOLDOWN = 0.8;
const CORPSE_TIME = 1.2;      // s del mucchietto d'ossa prima di sparire

/** Scheletro della modalita' Specchio: esce da terra, porta un'equazione sopra la testa e
 *  insegue il player attorno all'acqua (NavGrid della scena); da vicino attacca con la
 *  spada. Si risolve come gli altri nemici: stessa interfaccia di MathEnemy (solved,
 *  hitbox, takeValue, topRight, dead), cosi' i proiettili lo colpiscono senza codice in
 *  piu'. Risolta l'equazione crolla in un mucchietto d'ossa. */
export default class Skeleton {
  /** foglio e animazioni: Marcher.js li cambia per lo slime */
  get look() { return LOOK; }

  constructor(scene, x, y, expr) {
    this.scene = scene;
    this.isSkeleton = true;
    this.x = x;               // piedi
    this.y = y;
    this.expr = expr;
    this.startExpr = null;    // niente conto dei colpi minimi (lo fa solo la campagna)
    this.solved = false;
    this.dead = false;
    this.facing = "down";
    this.state = "rise";
    this.frame = 0;
    this.frameT = 0;
    this.cooldown = 0;
    this.hitDone = false;
    this.corpseT = 0;

    const { sheet, cols, feet, anims } = this.look;
    this.sprite = scene.add.sprite(x, y - feet, sheet, anims.rise.row * cols + anims.rise.frames - 1).setOrigin(0.5, 0);
    this.text = new MathText(scene, x, y).setDepth(DEPTH.worldFx - 30).setAlpha(0);
    this.hitbox = new Phaser.Geom.Rectangle(-100, -100, 0, 0); // mentre esce da terra non si colpisce
    this.text.setValue(expr);
    this.sync();
  }

  /** equazione nuova (cambio di fase: quella vecchia coi proiettili nuovi sarebbe un'altra cosa) */
  setExpr(expr) {
    if (this.solved) return;
    this.expr = expr;
    this.text.setValue(expr);
    this.sync();
  }

  get topRight() {
    return { x: this.x + this.text.textW / 2 + 2, y: this.textY - this.text.textH / 2 - 2 };
  }

  get textY() {
    return this.y - this.look.head - this.text.textH / 2 - 3;
  }

  takeValue(value, op) {
    if (this.solved || this.state === "rise") return;
    this.expr = this.expr.apply(op, value);
    this.text.setValue(this.expr);
    this.scene.tweens.add({ targets: this.text, scale: { from: 1.35, to: 1 }, duration: 140 });
    if (this.expr.isSolved()) {
      this.solved = true;
      this.text.setColor(0x2e6b1f);
      this.play("death");
    } else if (this.state !== "attack") {
      this.play("hurt"); // si ferma un attimo, l'attacco a meta' invece non si interrompe
    }
    this.sync();
  }

  play(state) {
    this.state = state;
    this.frame = 0;
    this.frameT = 0;
    this.hitDone = false;
  }

  /** target: piedi del player; alive: il player si puo' ancora colpire */
  update(dt, target, alive) {
    const anim = this.look.anims[this.state];
    this.frameT += dt;
    let ended = false;
    if (this.frameT >= anim.time) {
      this.frameT -= anim.time;
      if (this.frame < anim.frames - 1) this.frame++;
      else if (anim.single || this.state === "attack" || this.state === "hurt") ended = true;
      else this.frame = 0;
    }
    this.cooldown = Math.max(0, this.cooldown - dt);

    if (this.state === "rise") {
      this.text.setAlpha(Math.min(1, this.text.alpha + dt * 2));
      if (ended) this.play("idle");
    } else if (this.state === "death") {
      if (ended) this.fallen = true;
      if (this.fallen) {
        this.corpseT += dt;
        this.sprite.setAlpha(Math.max(0, 1 - this.corpseT / CORPSE_TIME));
        this.text.setAlpha(this.sprite.alpha);
        if (this.corpseT >= CORPSE_TIME) {
          this.dead = true;
          this.scene.onEnemySolved(this);
          this.destroy();
          return;
        }
      }
    } else if (this.state === "hurt") {
      if (ended) this.play("idle");
    } else if (this.state === "attack") {
      if (!this.hitDone && this.frame >= HIT_FRAME) {
        this.hitDone = true;
        if (alive && Math.hypot(target.x - this.x, target.y - this.y) <= HIT_RANGE) this.scene.hurtPlayer(DAMAGE, this.x, this.y - 8);
      }
      if (ended) {
        this.cooldown = ATTACK_COOLDOWN;
        this.play("idle");
      }
    } else {
      this.think(dt, target, alive);
    }
    this.sync();
  }

  /** idle / walk: vicino al player attacca, altrimenti segue la griglia */
  think(dt, target, alive) {
    const dx = target.x - this.x;
    const dy = target.y - this.y;
    const d = Math.hypot(dx, dy);
    if (alive && d <= ATTACK_RANGE) {
      this.face(dx, dy);
      if (this.cooldown <= 0) this.play("attack");
      else if (this.state !== "idle") this.play("idle");
      return;
    }
    if (!alive) {
      if (this.state !== "idle") this.play("idle");
      return;
    }
    // prossimo punto della griglia; nella stessa cella del player si va dritti
    const step = this.scene.nav.next(this.x, this.y) ?? target;
    const mx = step.x - this.x;
    const my = step.y - this.y;
    const m = Math.hypot(mx, my);
    if (m < 0.5) return;
    const move = Math.min(m, SPEED * dt);
    this.x += (mx / m) * move;
    this.y += (my / m) * move;
    this.face(dx, dy);
    if (this.state !== "walk") this.play("walk");
  }

  face(dx, dy) {
    if (Math.abs(dx) > Math.abs(dy)) this.facing = dx > 0 ? "right" : "left";
    else this.facing = dy > 0 ? "down" : "up";
  }

  sync() {
    const { cols, feet, anims } = this.look;
    const anim = anims[this.state];
    const f = anim.reverse ? anim.frames - 1 - this.frame : this.frame;
    const row = anim.row + (this.state === "death" || this.state === "rise" ? 0 : DIR_ROW[this.facing]);
    this.sprite.setFrame(row * cols + f).setFlipX(this.facing === "left" && anim.row !== anims.death.row);
    this.sprite.setPosition(Math.round(this.x), Math.round(this.y - feet)).setDepth(this.y);
    this.text.setPosition(Math.round(this.x), Math.round(this.textY));

    // colpibile sul corpo e sull'equazione (da sotto la formula fino ai piedi)
    if (this.state === "rise" || this.solved) {
      this.hitbox.setTo(-100, -100, 0, 0);
    } else {
      const w = Math.max(16, this.text.textW);
      const top = this.textY - this.text.textH / 2;
      this.hitbox.setTo(this.x - w / 2, top, w, this.y - top);
    }
  }

  destroy() {
    this.sprite.destroy();
    this.text.destroy();
  }
}
