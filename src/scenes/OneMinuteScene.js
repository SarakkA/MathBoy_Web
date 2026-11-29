import { LOGICAL_WIDTH as W, DEATH_DURATION, DEPTH } from "../config/settings.js";
import { t } from "../core/i18n.js";
import { shadowText } from "../core/utils.js";
import { newOneMinuteRun } from "../core/run.js";
import { getProfile } from "../core/profile.js";
import { generateEnemy } from "../math/generators.js";
import MathEnemy from "../entities/enemies/MathEnemy.js";
import Door from "../entities/Door.js";
import BaseLevelScene from "./BaseLevelScene.js";

// one_minute_state.py, difficolta' "Equazione" (quella del menu)
const MAP = "Freestyle_map";
const DURATION = 60;     // s
const MAX_LEVEL = 3;     // equazioni di livello 1..3 a caso
const HURRY = 10;        // ultimi secondi: timer rosso che pulsa
const END_FADE_MS = 900;

/** Modalita' 1 Minuto (one_minute_state.py): 60 secondi per risolvere piu' equazioni
 *  possibile. I nemici stanno fermi; appena uno sparisce ne compare un altro nello
 *  stesso punto. Niente monete: il punteggio sono le equazioni risolte, che vanno
 *  nella classifica online "1 Minute" (la stessa del .exe). La porta e' aperta:
 *  attraversarla chiude la partita prima del tempo, come sul desktop. */
export default class OneMinuteScene extends BaseLevelScene {
  constructor() {
    super("OneMinute");
  }

  init() {
    this.run = newOneMinuteRun(getProfile().skin);
  }

  create() {
    const L = this.createMap(MAP);
    this.door = new Door(this, L.door.x, L.door.y);
    this.door.open();
    this.createCommon(L, { hud: { coins: false } });

    // mappa piu' stretta dello schermo (544 px su 640): centrata invece che appoggiata a sinistra
    if (this.mapW < W) this.cameras.main.setBounds(-(W - this.mapW) / 2, 0, W, this.mapH);

    this.kills = 0;
    this.timeLeft = DURATION;
    this.lastSecond = DURATION;
    this.deathTimer = 0;
    this.enemies = L.enemies.map((p) => this.spawnAt(p.x, p.y));

    // HUD: tempo grande in alto al centro (su un riquadro scuro, sopra la mappa si leggerebbe
    // male), equazioni risolte sotto i cuori
    this.add.graphics().setScrollFactor(0).setDepth(DEPTH.hud - 1)
      .fillStyle(0x000000, 0.45).fillRoundedRect(W / 2 - 30, 4, 60, 40, 6)
      .lineStyle(1, 0xffffff, 0.35).strokeRoundedRect(W / 2 - 29.5, 4.5, 59, 39, 6);
    this.timerText = shadowText(this, W / 2, 8, "gold32", String(DURATION)).setOrigin(0.5, 0)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    this.killsText = shadowText(this, 12, 50, "gold12", "Kills: 0").setOrigin(0, 0.5)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    this.tickSfx = this.sound.add("blip_sfx", { volume: 0.3 });
  }

  spawnAt(x, y) {
    const { expr, solveDelay } = generateEnemy({ kind: "equation", level: Phaser.Math.Between(1, MAX_LEVEL) });
    const e = new MathEnemy(this, x, y, expr, solveDelay);
    e.home = { x, y };
    return e;
  }

  /** equazione sparita: +1 e subito un'altra al suo posto (handle_specific_event) */
  onEnemySolved(enemy) {
    this.debrisFx.explode(8, enemy.x, enemy.y);
    this.kills++;
    this.killsText.setText(`Kills: ${this.kills}`);
    for (const o of [this.killsText.main, this.killsText.shadow]) {
      this.tweens.add({ targets: o, scale: { from: 1.5, to: 1 }, duration: 200, ease: "Back.Out" });
    }
    this.floatingText({ x: enemy.x, y: enemy.y - 10 }, "+1", 0xffd700);
    if (this.gameState === "play") this.enemies.push(this.spawnAt(enemy.home.x, enemy.home.y));
  }

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.hud.update(dt, this.input.activePointer);
    if (this.gameState !== "play") return;
    this.elapsed += dt;

    const c = this.player.center;
    this.player.update(dt, this.controls.getMove(), this.controls.getAim(c), this.playerObstacles);
    this.controls.update(false);
    this.updateCharge(dt);
    this.updateBullets(dt);
    for (const e of this.enemies) e.update(dt);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.applyContactDamage(dt);
    this.checkDeath(dt);
    if (this.gameState !== "play") return;

    this.updateTimer(dt);
    if (this.door.touches(this.player.hitbox)) this.finish(false);

    this.drawHpBar();
    this.drawAimDots();
  }

  updateTimer(dt) {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    const sec = Math.ceil(this.timeLeft);
    this.timerText.setText(String(sec));
    if (sec !== this.lastSecond) {
      this.lastSecond = sec;
      // ultimi 10 secondi: rosso, un "bip" e un battito a ogni secondo
      if (sec <= HURRY && sec > 0) {
        this.timerText.main.setTint(0xff4040);
        this.tickSfx.play();
        for (const o of [this.timerText.main, this.timerText.shadow]) {
          this.tweens.add({ targets: o, scale: { from: 1.4, to: 1 }, duration: 250, ease: "Quad.Out" });
        }
      }
    }
    if (this.timeLeft <= 0) this.finish(true);
  }

  /** come LevelScene: si rinasce dopo l'animazione; finite le vite la partita finisce */
  checkDeath(dt) {
    const p = this.player;
    const run = this.run;
    if (!p.isDead) {
      if (run.hp > 0) return;
      run.hp = 0;
      p.startDeath();
      this.deathTimer = 0;
      this.hud.blinkHeart(run.lives - 1);
      return;
    }
    this.deathTimer += dt;
    if (run.lives <= 1 && this.deathTimer >= 2) {
      run.lives = 0;
      this.finish(false);
    } else if (run.lives > 1 && this.deathTimer >= DEATH_DURATION) {
      run.lives -= 1;
      run.hp = run.hpMax;
      p.revive();
    }
  }

  /** fine partita (load_next_state): scritta "tempo scaduto", dissolvenza, statistiche */
  finish(timeUp) {
    if (this.gameState !== "play") return;
    this.gameState = "over";
    this.hpBar.clear();
    this.aimDots.clear();
    if (timeUp) {
      const msg = shadowText(this, W / 2, this.cameras.main.height / 2, "gold32", t("web.time_up"), 0xffd700)
        .setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH.overlay);
      for (const o of [msg.main, msg.shadow]) {
        this.tweens.add({ targets: o, scale: { from: 0.3, to: 1 }, duration: 350, ease: "Back.Out" });
      }
    }
    this.time.delayedCall(timeUp ? 700 : 0, () => {
      this.cameras.main.fadeOut(END_FADE_MS);
      this.cameras.main.once("camerafadeoutcomplete", () => {
        this.scene.start("Stats", { mode: "oneminute", kills: this.kills });
      });
    });
  }
}
