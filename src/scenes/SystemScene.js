import { LOGICAL_WIDTH as W, DEATH_DURATION, DEPTH } from "../config/settings.js";
import { shadowText, formatDuration } from "../core/utils.js";
import { newSystemRun } from "../core/run.js";
import { getProfile } from "../core/profile.js";
import { generateSystem } from "../math/systemXY.js";
import SystemEnemy from "../entities/enemies/SystemEnemy.js";
import Door from "../entities/Door.js";
import BaseLevelScene from "./BaseLevelScene.js";

// stanza grande quanto lo schermo, pavimento chiaro e uniforme (tools/make_systems_map.py)
const MAP = "Sistemi_map";
// la serie: livello di ogni sistema, in ordine (src/math/systemXY.js generateSystem)
const SERIES = [1, 1, 2, 2, 3, 3];
const NEXT_DELAY = 600;  // ms tra un sistema risolto e il successivo
const END_FADE_MS = 900;

/** Modalita' Sistemi (solo web): sistemi lineari 2x2 in x e y, uno alla volta, con i
 *  proiettili -1, 2, 3, x, y. Ogni riga si colpisce da sola; il confronto (primo passaggio) e
 *  la sostituzione numerica (ultimo) partono da soli (entities/enemies/SystemEnemy.js). Cronometro che corre; la porta aperta
 *  chiude la partita prima della fine della serie. */
export default class SystemScene extends BaseLevelScene {
  constructor() {
    super("Systems");
  }

  init() {
    this.run = newSystemRun(getProfile().skin);
  }

  /** di solito la mappa la carica gia' BootScene (ALL_MAPS); se il browser tiene in cache un
   *  worlds.js vecchio, senza Sistemi_map, la scena se la carica da sola invece di restare nera */
  preload() {
    if (!this.cache.json.exists(`map_${MAP}`)) this.load.json(`map_${MAP}`, `assets/maps/${MAP}.json`);
    if (!this.textures.exists(`map_${MAP}`)) this.load.image(`map_${MAP}`, `assets/maps/${MAP}.png`);
  }

  create() {
    const L = this.createMap(MAP);
    this.door = new Door(this, L.door.x, L.door.y);
    this.door.open();
    this.createCommon(L, { hud: { coins: false } });
    this.systemPos = L.enemies[0]; // centro del sistema, in alto sopra il player

    this.solved = 0;
    this.deathTimer = 0;
    this.system = null;

    // HUD: cronometro in alto al centro, sistemi risolti sotto i cuori
    this.add.graphics().setScrollFactor(0).setDepth(DEPTH.hud - 1)
      .fillStyle(0x000000, 0.45).fillRoundedRect(W / 2 - 40, 4, 80, 28, 6)
      .lineStyle(1, 0xffffff, 0.35).strokeRoundedRect(W / 2 - 39.5, 4.5, 79, 27, 6);
    this.timerText = shadowText(this, W / 2, 9, "gold16", "0:00").setOrigin(0.5, 0)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    this.countText = shadowText(this, 12, 50, "gold12", "").setOrigin(0, 0.5)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    this.updateCount();
    this.spawnNext();
  }

  updateCount() {
    this.countText.setText(`${this.solved} / ${SERIES.length}`);
  }

  spawnNext() {
    const { rows } = generateSystem(SERIES[this.solved]);
    this.system = new SystemEnemy(this, this.systemPos.x, this.systemPos.y, rows);
    this.enemies = this.enemies.filter((e) => !e.dead).concat(this.system.facades);
    this.tweens.add({ targets: this.system.allTexts(), alpha: { from: 0, to: 1 }, duration: 300 });
  }

  onEnemySolved(system) {
    this.debrisFx.explode(12, system.x, system.y);
    this.solved++;
    this.updateCount();
    for (const o of [this.countText.main, this.countText.shadow]) {
      this.tweens.add({ targets: o, scale: { from: 1.5, to: 1 }, duration: 200, ease: "Back.Out" });
    }
    this.floatingText({ x: system.x, y: system.y - 20 }, "+1", 0xffd700);
    this.system = null;
    if (this.solved >= SERIES.length) {
      this.time.delayedCall(NEXT_DELAY, () => this.finish());
    } else {
      this.time.delayedCall(NEXT_DELAY, () => { if (this.gameState === "play") this.spawnNext(); });
    }
  }

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.hud.update(dt, this.input.activePointer);
    if (this.gameState !== "play") return;
    this.elapsed += dt;
    this.timerText.setText(formatDuration(Math.floor(this.elapsed)));

    const c = this.player.center;
    this.player.update(dt, this.controls.getMove(), this.controls.getAim(c), this.playerObstacles);
    this.controls.update(false);
    this.updateCharge(dt);
    this.updateBullets(dt);
    this.system?.update(dt);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.applyContactDamage(dt);
    this.checkDeath(dt);
    if (this.gameState !== "play") return;

    if (this.door.touches(this.player.hitbox)) this.finish();
    this.drawHpBar();
    this.drawAimDots();
  }

  /** come OneMinuteScene: si rinasce dopo l'animazione; finite le vite la partita finisce */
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
      this.finish();
    } else if (run.lives > 1 && this.deathTimer >= DEATH_DURATION) {
      run.lives -= 1;
      run.hp = run.hpMax;
      p.revive();
    }
  }

  finish() {
    if (this.gameState !== "play") return;
    this.gameState = "over";
    this.hpBar.clear();
    this.aimDots.clear();
    this.cameras.main.fadeOut(END_FADE_MS);
    this.cameras.main.once("camerafadeoutcomplete", () => {
      this.scene.start("Stats", { mode: "systems", solved: this.solved, total: SERIES.length, runTime: this.elapsed });
    });
  }
}
