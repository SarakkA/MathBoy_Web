import { LOGICAL_WIDTH as W, DEPTH, VIOLA } from "../config/settings.js";
import { t } from "../core/i18n.js";
import { shadowText } from "../core/utils.js";
import { newTrainingRun } from "../core/run.js";
import { getProfile } from "../core/profile.js";
import {
  trainingNumber, trainingEquation, TRAINING_NUMBER_TIERS, TRAINING_EQUATION_TIERS,
} from "../math/generators.js";
import { generateSystem } from "../math/systemXY.js";
import MathEnemy from "../entities/enemies/MathEnemy.js";
import SystemEnemy from "../entities/enemies/SystemEnemy.js";
import Door from "../entities/Door.js";
import BaseLevelScene from "./BaseLevelScene.js";
import { changeScene } from "../ui/transitions.js";

// mappa a quattro zone (tools/make_training_map.py)
const MAP = "Training_map";
const NUMBERS = [1, 2, 3, 5];
// cosa c'e' in ogni zona: proiettili, colore dell'anello del selettore, nemici.
// Fuori dalle zone (i corridoi e la piazzetta) si hanno i proiettili dei numeri
const ZONES = {
  num: { label: "web.training_num", values: NUMBERS, ring: VIOLA },
  eq: { label: "web.training_eq", values: NUMBERS, ring: VIOLA },
  sys2: { label: "web.training_sys2", values: [...NUMBERS, "x", "y"], ring: 0x4fa3ff },
  sys3: { label: "web.training_sys3", values: [...NUMBERS, "x", "y", "z"], ring: 0xffd23f },
};
// numeri ed equazioni: ogni postazione ha una difficolta' fissa (generators.js trainingNumber,
// trainingEquation), mescolate a ogni ingresso: facili, medi e frazioni ci sono subito
const SYS2_LEVELS = [1, 2, 3];        // systemXY.js LEVELS: 2x2
const SYS3_LEVELS = [4, 5];           // 3x3
const RESPAWN_MS = 900;               // un nemico risolto torna (nuovo) dopo questo tempo
const GAINED = 0xffd700;
const LOST = 0xff7a6a;

/** Modalita' Allenamento (solo web): niente tempo, niente vite, niente classifica.
 *  Una mappa con quattro zone: numeri, equazioni, sistemi 2x2 e sistemi 3x3. Ogni nemico
 *  risolto torna, nuovo, al suo posto. I proiettili cambiano con la zona in cui si sta:
 *  1 2 3 5 tra numeri ed equazioni, piu' x e y nei 2x2, piu' anche z nei 3x3.
 *  Si esce dalla porta in alto (o dal menu di pausa). */
export default class TrainingScene extends BaseLevelScene {
  constructor() {
    super("Training");
  }

  init() {
    this.run = newTrainingRun(getProfile().skin);
  }

  /** di solito la mappa la carica gia' BootScene; con un worlds.js vecchio in cache la scena
   *  se la carica da sola invece di restare nera (come SystemScene) */
  preload() {
    if (!this.cache.json.exists(`map_${MAP}`)) this.load.json(`map_${MAP}`, `assets/maps/${MAP}.json`);
    if (!this.textures.exists(`map_${MAP}`)) this.load.image(`map_${MAP}`, `assets/maps/${MAP}.png`);
  }

  create() {
    const L = this.createMap(MAP);
    this.zoneRects = L.zones.map((z) => ({ id: z.id, rect: new Phaser.Geom.Rectangle(z.x, z.y, z.width, z.height) }));
    this.door = new Door(this, L.door.x, L.door.y);
    this.door.open(); // allenamento: si puo' uscire quando si vuole
    this.createCommon(L, { hud: { coins: false } });

    this.systems = [];
    this.assignTiers(L.spawns.num, TRAINING_NUMBER_TIERS);
    this.assignTiers(L.spawns.eq, TRAINING_EQUATION_TIERS);
    for (const p of L.spawns.num) this.spawnMath("num", p);
    for (const p of L.spawns.eq) this.spawnMath("eq", p);
    for (const p of L.spawns.sys2) this.spawnSystem("sys2", p);
    for (const p of L.spawns.sys3) this.spawnSystem("sys3", p);

    // nome della zona in alto al centro, su un riquadro scuro
    this.zoneBox = this.add.graphics().setScrollFactor(0).setDepth(DEPTH.hud - 1);
    this.zoneText = shadowText(this, W / 2, 10, "gold16", "").setOrigin(0.5, 0)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    this.blip = this.sound.add("blip_sfx", { volume: 0.3 });
    this.zone = undefined;
    this.updateZone(true);
  }

  // --- nemici ---

  /** una difficolta' per postazione, in ordine casuale (se le postazioni sono piu' delle
   *  difficolta', si ricomincia dalla lista); il nemico che torna ha la stessa */
  assignTiers(homes, tiers) {
    const order = Phaser.Utils.Array.Shuffle([...tiers]);
    homes.forEach((home, i) => { home.tier = order[i % order.length]; });
  }

  spawnMath(kind, home) {
    const e = kind === "num"
      ? new MathEnemy(this, home.x, home.y, trainingNumber(home.tier), 1)
      : new MathEnemy(this, home.x, home.y, trainingEquation(home.tier), 2);
    e.home = home;
    e.kind = kind;
    this.tweens.add({ targets: e.text, alpha: { from: 0, to: 1 }, duration: 300 });
    this.enemies.push(e);
  }

  spawnSystem(kind, home) {
    const levels = kind === "sys2" ? SYS2_LEVELS : SYS3_LEVELS;
    const { rows } = generateSystem(Phaser.Utils.Array.GetRandom(levels));
    const s = new SystemEnemy(this, home.x, home.y, rows);
    s.home = home;
    s.kind = kind;
    this.tweens.add({ targets: s.allTexts(), alpha: { from: 0, to: 1 }, duration: 300 });
    this.systems.push(s);
    this.enemies.push(...s.facades);
  }

  /** niente monete: un "+1" e, poco dopo, un nemico nuovo nello stesso posto */
  onEnemySolved(enemy) {
    this.debrisFx.explode(enemy.facades ? 12 : 8, enemy.x, enemy.y);
    this.floatingText({ x: enemy.x, y: enemy.y - 12 }, "+1", GAINED);
    this.time.delayedCall(RESPAWN_MS, () => {
      if (this.gameState !== "play") return;
      if (enemy.facades) this.spawnSystem(enemy.kind, enemy.home);
      else this.spawnMath(enemy.kind, enemy.home);
    });
  }

  /** allenamento: i nemici non fanno male */
  applyContactDamage() {}

  // --- zone e proiettili ---

  zoneAt(p) {
    return this.zoneRects.find((z) => z.rect.contains(p.x, p.y))?.id ?? null;
  }

  /** entrando in una zona: proiettili nuovi (quelli guadagnati e persi volano sopra il player),
   *  anello del selettore e nome della zona */
  updateZone(first = false) {
    const id = this.zoneAt(this.player.center);
    if (id === this.zone) return;
    this.zone = id;
    const cfg = ZONES[id];
    const run = this.run;
    const values = cfg ? cfg.values : NUMBERS;
    const gained = values.filter((v) => !run.values.includes(v));
    const lost = run.values.filter((v) => !values.includes(v));
    const selected = run.values[run.valueIndex];
    run.values = [...values];
    run.valueIndex = values.includes(selected) ? values.indexOf(selected) : Math.min(run.valueIndex, values.length - 1);
    run.ringColor = cfg ? cfg.ring : VIOLA;
    this.showZoneName(cfg ? t(cfg.label) : "");
    if (first || (!gained.length && !lost.length)) return;

    this.blip.play();
    const c = this.player.center;
    const parts = [...gained.map((v) => [`+${v}`, GAINED]), ...lost.map((v) => [`-${v}`, LOST])];
    parts.forEach(([text, color], i) => {
      const x = c.x + (i - (parts.length - 1) / 2) * 18;
      const ft = shadowText(this, x, c.y - 26, "gold16", text, color).setOrigin(0.5).setDepth(DEPTH.worldFx);
      for (const o of [ft.main, ft.shadow]) {
        this.tweens.add({ targets: o, scale: { from: 0.4, to: 1 }, duration: 220, ease: "Back.Out" });
      }
      this.tweens.add({
        targets: [ft.main, ft.shadow], y: "-=18", alpha: 0, delay: 650, duration: 500,
        onComplete: () => ft.destroy(),
      });
    });
  }

  showZoneName(text) {
    for (const o of [this.zoneText.main, this.zoneText.shadow]) { this.tweens.killTweensOf(o); o.setScale(1); }
    this.zoneText.setText(text);
    this.zoneBox.clear();
    if (!text) return;
    const w = this.zoneText.main.width + 20;
    this.zoneBox.fillStyle(0x000000, 0.45).fillRoundedRect(W / 2 - w / 2, 4, w, 26, 6)
      .lineStyle(1, 0xffffff, 0.35).strokeRoundedRect(W / 2 - w / 2 + 0.5, 4.5, w - 1, 25, 6);
    for (const o of [this.zoneText.main, this.zoneText.shadow]) {
      this.tweens.add({ targets: o, scale: { from: 1.3, to: 1 }, duration: 220, ease: "Back.Out" });
    }
  }

  // --- ciclo ---

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.hud.update(dt, this.input.activePointer);
    if (this.gameState !== "play") return;
    this.elapsed += dt;

    const c = this.player.center;
    this.player.update(dt, this.controls.getMove(), this.controls.getAim(c), this.playerObstacles);
    this.controls.update(false);
    this.updateZone();
    this.updateCharge(dt);
    this.updateBullets(dt);
    for (const e of this.enemies) e.update?.(dt);
    for (const s of this.systems) s.update(dt);
    this.systems = this.systems.filter((s) => !s.dead);
    this.enemies = this.enemies.filter((e) => !e.dead);

    if (this.door.touches(this.player.hitbox)) this.leave();
    this.drawAimDots();
  }

  /** porta: si torna al menu */
  leave() {
    this.gameState = "leaving";
    this.aimDots.clear();
    changeScene(this, "Menu");
  }
}
