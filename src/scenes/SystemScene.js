import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H, DEATH_DURATION, DEPTH } from "../config/settings.js";
import { shadowText, formatDuration } from "../core/utils.js";
import { t } from "../core/i18n.js";
import { newSystemRun } from "../core/run.js";
import { getProfile } from "../core/profile.js";
import { generateSystem, LEVELS } from "../math/systemXY.js";
import SystemEnemy from "../entities/enemies/SystemEnemy.js";
import { setMathFonts } from "../ui/mathText.js";
import Door from "../entities/Door.js";
import BaseLevelScene from "./BaseLevelScene.js";

// stanza grande quanto lo schermo: prato con una radura di terra sotto le equazioni
// (tools/make_systems_map.py)
const MAP = "Sistemi_map";
// la serie: livello di ogni sistema, in ordine (src/math/systemXY.js LEVELS):
// 1-3 sistemi 2x2 sempre piu' difficili da confrontare (l'ultimo con una frazione), 4-5 sistemi
// 3x3 (l'ultimo con tutti e tre i confronti e una frazione)
const SERIES = [1, 2, 3, 4, 5];
const NEXT_DELAY = 600;  // ms tra un sistema risolto e il successivo
const END_FADE_MS = 900;
const BANNER_MS = 2600;  // annuncio del proiettile z
// riquadro del contatore sotto i cuori: "SISTEMA 1/5" e un pallino per sistema
const COUNT_BOX = { x: 8, y: 46, w: 92, h: 34 };
const PIP_GAP = 14;
const GOLD = 0xffd700;
// font delle formule: Trebuchet senza sfumature (tools/make_formula_font.py), dove il 3 del Gold
// sembrava un 8. Solo in questa modalita': le altre restano col Gold
const FORMULA_FONTS = { int: "trebuc16", frac: "trebuc12", small: "trebuc10" };

/** Modalita' Sistemi (solo web): una serie di sistemi lineari, uno alla volta, prima 2x2 in
 *  x e y con i proiettili -1, 2, 3, x, y, poi 3x3: col primo arriva il proiettile z.
 *  Ogni riga si colpisce da sola; i confronti e le sostituzioni numeriche partono da soli
 *  (entities/enemies/SystemEnemy.js). Cronometro che corre; la porta aperta chiude la partita
 *  prima della fine della serie. */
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
    for (const size of [10, 12, 16]) {
      const key = `trebuc${size}`;
      if (!this.cache.bitmapFont.exists(key)) this.load.bitmapFont(key, `assets/fonts/${key}.png`, `assets/fonts/${key}.xml`);
    }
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

    // HUD: cronometro in alto al centro, contatore dei sistemi sotto i cuori
    const hudBox = (x, y, w, h) => this.add.graphics().setScrollFactor(0).setDepth(DEPTH.hud - 1)
      .fillStyle(0x000000, 0.45).fillRoundedRect(x, y, w, h, 6)
      .lineStyle(1, 0xffffff, 0.35).strokeRoundedRect(x + 0.5, y + 0.5, w - 1, h - 1, 6);
    hudBox(W / 2 - 40, 4, 80, 28);
    this.timerText = shadowText(this, W / 2, 9, "gold16", "0:00").setOrigin(0.5, 0)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    this.createCounter(hudBox);
    setMathFonts(FORMULA_FONTS);
    this.events.once("shutdown", () => setMathFonts(null));
    this.spawnNext();
  }

  /** "SISTEMA 1/5" (il sistema in corso, da 1) e sotto un pallino per sistema:
   *  oro i risolti, bianco che pulsa quello in corso, scuri i prossimi */
  createCounter(hudBox) {
    const b = COUNT_BOX;
    hudBox(b.x, b.y, b.w, b.h);
    shadowText(this, b.x + 7, b.y + 6, "gold12", t("web.system_label"), 0xd8d8d8).setOrigin(0, 0)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    this.countText = shadowText(this, b.x + b.w - 7, b.y + 3, "gold16", "", GOLD).setOrigin(1, 0)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    const x0 = b.x + b.w / 2 - ((SERIES.length - 1) * PIP_GAP) / 2;
    this.pips = SERIES.map((_, k) => this.add.circle(Math.round(x0 + k * PIP_GAP), b.y + b.h - 8, 3.5)
      .setScrollFactor(0).setDepth(DEPTH.hud));
    this.updateCount();
  }

  updateCount() {
    const total = SERIES.length;
    this.countText.setText(`${Math.min(this.solved + 1, total)}/${total}`);
    this.pips.forEach((p, k) => {
      this.tweens.killTweensOf(p);
      p.setScale(1);
      if (k < this.solved) p.setFillStyle(GOLD, 1).setStrokeStyle(1, 0x7a5c00, 1);
      else if (k === this.solved) {
        p.setFillStyle(0xffffff, 1).setStrokeStyle(1, GOLD, 1);
        this.tweens.add({ targets: p, scale: 1.45, duration: 450, yoyo: true, repeat: -1, ease: "Sine.InOut" });
      } else p.setFillStyle(0xffffff, 0.18).setStrokeStyle(1, 0xffffff, 0.35);
    });
  }

  spawnNext() {
    const level = SERIES[this.solved];
    if (LEVELS[level].n === 3 && !this.run.values.includes("z")) this.unlockZ();
    const { rows } = generateSystem(level);
    this.system = new SystemEnemy(this, this.systemPos.x, this.systemPos.y, rows);
    this.enemies = this.enemies.filter((e) => !e.dead).concat(this.system.facades);
    this.tweens.add({ targets: this.system.allTexts(), alpha: { from: 0, to: 1 }, duration: 300 });
  }

  /** primo sistema 3x3: arriva il proiettile z, gia' in mano (la HUD rifa' il selettore da sola) */
  unlockZ() {
    const run = this.run;
    run.values.push("z");
    run.valueIndex = run.values.indexOf("z");
    const y = H / 2 + 40;
    const title = shadowText(this, W / 2, y, "gold16", t("web.new_bullet_z")).setOrigin(0.5)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    const sub = shadowText(this, W / 2, y + 20, "gold12", t("web.systems_3x3")).setOrigin(0.5)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    const parts = [title.main, title.shadow, sub.main, sub.shadow];
    title.main.setTint(0xffd700);
    this.tweens.add({ targets: [title.main, title.shadow], scale: { from: 0, to: 1 }, duration: 400, ease: "Back.Out" });
    this.tweens.add({
      targets: parts, alpha: 0, delay: BANNER_MS, duration: 500,
      onComplete: () => parts.forEach((p) => p.destroy()),
    });
  }

  onEnemySolved(system) {
    this.debrisFx.explode(12, system.x, system.y);
    this.solved++;
    this.updateCount();
    // il pallino appena risolto diventa oro con un salto; il numero passa al sistema dopo
    const done = this.pips[this.solved - 1];
    if (done) this.tweens.add({ targets: done, scale: { from: 2.2, to: 1 }, duration: 350, ease: "Back.Out" });
    if (this.solved < SERIES.length) {
      for (const o of [this.countText.main, this.countText.shadow]) {
        this.tweens.add({ targets: o, scale: { from: 1.5, to: 1 }, duration: 250, ease: "Back.Out" });
      }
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
