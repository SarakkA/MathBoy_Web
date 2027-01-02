import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H, DEPTH, ORO } from "../config/settings.js";
import { IS_LOCAL } from "../config/edition.js";
import { t } from "../core/i18n.js";
import { shadowText, formatDuration, overlaps } from "../core/utils.js";
import { Path, March } from "../core/march.js";
import { TOWER_WAVES } from "../config/powersTower.js";
import { makePowers } from "../math/powers.js";
import Marcher, { SlimeMarcher } from "../entities/enemies/Marcher.js";
import Chest from "../entities/Chest.js";
import DialogBox from "../ui/DialogBox.js";
import { floatingReward } from "../ui/floatingReward.js";
import PowersScene from "./PowersScene.js";

// --- da regolare giocando; ondate e velocita' in config/powersTower.js.
// In locale ?speed=1.5 moltiplica la velocita', ?ondata=3 comincia da li' ---
const GAP = 115;              // px fra uno scheletro e l'altro
const HEAD_START = 480;       // px: dove finisce l'ingresso di corsa
const ENTER_SPEED = 90;       // px/s dell'ingresso
const ENTRY = 80;             // px: dove rispunta chi ha colpito la torre
const LIVES = 3;
const DANGER = 200;           // px dalla torre: l'allarme lampeggia piu' forte
const END_PAUSE = 800;        // ms prima di accettare "gioca ancora"
const FEET_DY = 6;            // i piedi stanno poco sotto il centro del sentiero
const LIFT = 17;              // px: la scritta di chi sorpassa sale sopra l'altra
const LIFT_SPEED = 90;        // px/s

const NEXT_MS = 1400;          // ms fra un'ondata finita e quello che segue
const BANNER_MS = 1800;       // ms della scritta "Ondata 2/4"

const asked = (key) => (IS_LOCAL && Number(new URLSearchParams(window.location.search).get(key))) || 0;
const speedFactor = asked("speed") || 1;
const firstWave = Phaser.Math.Clamp(Math.floor(asked("ondata")) - 1, 0, TOWER_WAVES.length - 1);

// didascalia del baule: una pagina per arma, solo come si spara
const PAGES = [
  { key: "web.tower_root", mouse: "right" },
  { key: "web.tower_pow", mouse: "left" },
];
const ICONS = [8, 9];         // radice e potenza (ui/weaponIcon.js)

/** Potenze e radici, "difendi la torre" (solo web).
 *  Un baule sblocca radice e potenza insieme (con la sola radice un colpo sbagliato non si
 *  potrebbe annullare), poi le ondate (config/powersTower.js): sempre piu' difficili e veloci. Gli scheletri, con un'equazione
 *  in testa, seguono un sentiero a serpentina e non attaccano il player; chi arriva alla torre
 *  le da' un colpo (una vita) e ricomincia dall'inizio del sentiero.
 *  Le vite tornano tre a ogni ondata; finite quelle si riparte dalla stessa ondata. */
export default class PowersTowerScene extends PowersScene {
  constructor() {
    super("PowersTower");
  }

  init() {
    super.init();
    // ripresa dopo una sconfitta (again): si tiene sull'istanza, perche' i dati passati a
    // scene.start restano anche alle partite dopo
    const { wave = firstWave, time = 0, solved = 0 } = this.retry ?? {};
    const armed = Boolean(this.retry) || wave > 0;   // il baule si apre una volta sola
    this.retry = null;
    Object.assign(this, { wave, playTime: time, solvedBefore: solved });
    Object.assign(this.run, { lives: LIVES, canRoot: armed, canPow: armed });
  }

  /** chiamata da PowersScene.create */
  createEnemies() {
    this.path = new Path(this.mapData.path);
    this.alarm = this.add.graphics().setDepth(DEPTH.floor);
    this.march = null;        // solo durante un'ondata
    this.solvedCount = 0;     // in questa ondata
    this.total = TOWER_WAVES[this.wave].line.length;
    this.chest = null;
    this.dialog = new DialogBox(this);
    this.counter = shadowText(this, 12, H - 20, "gold12", "").setScrollFactor(0).setDepth(DEPTH.hud);
    this.updateCounter();
    // la scritta in alto si crea dopo (PowersScene.create)
    this.time.delayedCall(0, () => this.updateHint());
    if (this.run.canRoot) this.startWave();
    else this.spawnChest();
  }

  /** in alto, solo quando si hanno le armi */
  updateHint() {
    this.hint.setVisible(this.run.canRoot);
  }

  // --- baule e didascalia (come LevelScene, ma la didascalia ha due pagine) ---

  spawnChest() {
    this.chest = new Chest(this, this.mapData.chest, null);
    const { sprite } = this.chest;
    this.tweens.add({ targets: sprite, alpha: { from: 0, to: 1 }, duration: 300 });
    this.debrisFx.explode(8, sprite.x + 8, sprite.y + 14);
  }

  get wantsInteract() {
    return Boolean(this.chest) && (this.dialog.active || overlaps(this.player.hitbox, this.chest.area));
  }

  interact() {
    const { chest, dialog } = this;
    if (!chest || this.gameState !== "play") return;
    if (dialog.active) {
      if (!dialog.finished) {          // chi ha fretta vede subito la pagina intera
        dialog.shown = dialog.text.length;
        dialog.render();
      } else if (this.page + 1 < PAGES.length) {
        this.openPage(this.page + 1);
      } else {
        this.closeChest();
      }
      return;
    }
    if (chest.opened || chest.animating || !overlaps(this.player.hitbox, chest.area)) return;
    chest.hidePrompt();
    chest.startOpening();
    this.player.lockFacing(chest.center.x, chest.center.y);
  }

  openPage(i) {
    this.page = i;
    this.dialog.open(t(PAGES[i].key), PAGES[i].mouse);
  }

  updateChest(dt) {
    this.dialog.update(dt);
    const { chest } = this;
    if (!chest) return;
    chest.update(dt);
    if (!chest.justOpened) return;
    chest.justOpened = false;
    Object.assign(this.run, { canRoot: true, canPow: true });
    this.updateHint();
    ICONS.forEach((icon, i) => floatingReward(this, chest.center.x - 8 + (i ? 18 : -18), chest.center.y, icon));
    this.openPage(0);
  }

  closeChest() {
    const { sprite, aura } = this.chest;
    this.dialog.close();
    this.player.locked = false;
    this.chest = null;
    this.tweens.add({ targets: sprite, alpha: 0, delay: 600, duration: 500, onComplete: () => { sprite.destroy(); aura.destroy(); } });
    this.startWave();
  }

  // --- ondate ---

  startWave() {
    const { line } = TOWER_WAVES[this.wave];
    this.run.lives = LIVES;
    this.hud.setHearts(LIVES);
    this.total = line.length;
    this.solvedCount = 0;
    this.enemies = line.map((spec) => new (spec.slime ? SlimeMarcher : Marcher)(this, -500, 0, makePowers(spec)));
    this.march = new March(this.path, this.enemies, { gap: GAP, speed: ENTER_SPEED, entry: ENTRY });
    this.entering = true;
    this.placeMarchers();
    const banner = shadowText(this, W / 2, H / 2 - 40, "gold24", this.waveLabel(), ORO).setOrigin(0.5)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    this.tweens.add({
      targets: [banner.main, banner.shadow], alpha: 0, delay: BANNER_MS - 400, duration: 400, onComplete: () => banner.destroy(),
    });
  }

  waveLabel() {
    return t("web.tower_wave", { v: `${this.wave + 1}/${TOWER_WAVES.length}` });
  }

  waveCleared() {
    this.march = null;
    this.alarm.clear();
    this.updateCounter();
    if (this.wave + 1 === TOWER_WAVES.length) {
      this.finish(true);
      return;
    }
    this.solvedBefore += this.solvedCount;
    this.wave += 1;
    this.time.delayedCall(NEXT_MS, () => this.startWave());
  }

  /** mentre uno slime passa accanto a un altro la sua scritta sta piu' in alto */
  liftLabels(dt) {
    for (const e of this.enemies) {
      if (!(e instanceof SlimeMarcher)) continue;
      const near = this.enemies.some((o) => o !== e && !(o instanceof SlimeMarcher && o.lift > e.lift)
        && Math.abs(o.y - e.y) < 30 && Math.abs(o.x - e.x) < (o.text.textW + e.text.textW) / 2 + 6);
      const d = (near ? LIFT : 0) - e.lift;
      e.lift += Math.sign(d) * Math.min(Math.abs(d), LIFT_SPEED * dt);
    }
  }

  /** un colpo solo a testa: fra due vicini vale quello piu' vicino al proiettile */
  hitBy(b) {
    const far = (e) => Math.min(Math.hypot(b.x - e.x, b.y - e.textY), Math.hypot(b.x - e.x, b.y - (e.y - 8)));
    return super.hitBy(b).sort((m, n) => far(m) - far(n)).slice(0, 1);
  }

  placeMarchers() {
    for (const { item: e, s } of this.march.row) {
      const p = this.path.at(s);
      e.x = p.x;
      e.y = p.y + FEET_DY;
      if (!e.striking) e.face(p.dx, p.dy);
      e.sync();
    }
  }

  updateEnemies(dt) {
    this.updateChest(dt);
    const march = this.march;
    if (!march) return;
    this.playTime += dt;
    if (this.entering && march.head >= HEAD_START) {
      this.entering = false;
      march.speed = TOWER_WAVES[this.wave].speed * speedFactor;
    }
    for (const e of this.enemies) {
      e.walkSpeed = march.speed * (this.entering ? 1 : e.pace ?? 1);
      e.update(dt);           // qui crollano i risolti (onEnemySolved) e si colpisce la torre
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
    if (this.gameState !== "play" || !this.march) return;
    this.liftLabels(dt);
    for (const e of march.update(dt, (m) => m.canWalk && !m.solved, this.entering)) e.strike();
    this.placeMarchers();
    this.drawAlarm();
    this.updateCounter();
  }

  onEnemySolved(enemy) {
    this.debrisFx.explode(8, enemy.x, enemy.y);
    this.coinSound.play();
    this.march.remove(enemy);
    this.solvedCount++;
    if (this.solvedCount === this.total) this.waveCleared();
  }

  /** uno scheletro ha dato il suo colpo di spada alla torre (Marcher.think) */
  onTowerHit(enemy) {
    if (this.gameState !== "play") return;
    const run = this.run;
    const { x, y, width, height } = this.mapData.tower;
    const flash = this.add.rectangle(x, y, width, height, 0xff2828, 0.55).setOrigin(0).setDepth(y + height);
    this.tweens.add({ targets: flash, alpha: 0, duration: 450, onComplete: () => flash.destroy() });
    this.debrisFx.explode(10, x + width / 2, y + height);
    this.cameras.main.shake(150, 0.004);
    this.hud.blinkHeart(run.lives - 1);
    run.lives -= 1;
    this.march.restart(enemy);
    enemy.riseAgain();
    if (run.lives <= 0) this.finish(false);
  }

  /** alone rosso davanti alla porta quando qualcuno si avvicina */
  drawAlarm() {
    this.alarm.clear();
    const left = this.path.length - this.march.head;
    if (left > DANGER * 2) return;
    const end = this.path.at(this.path.length);
    const pulse = (Math.sin(this.elapsed * (left < DANGER ? 9 : 4)) + 1) / 2;
    this.alarm.fillStyle(0xff2828, (left < DANGER ? 0.3 : 0.12) + 0.2 * pulse).fillEllipse(end.x, end.y + 2, 52, 24);
  }

  updateCounter() {
    this.counter.setText(`${formatDuration(this.playTime)}   ${this.solvedCount}/${this.total}`);
  }

  /** dopo una vittoria si ricomincia da capo, dopo una sconfitta dalla stessa ondata */
  again() {
    this.retry = this.won ? null : { wave: this.wave, time: this.playTime, solved: this.solvedBefore };
    this.scene.restart();
  }

  finish(won) {
    this.won = won;
    this.gameState = "over";
    this.updateCounter();
    this.aimDots.clear();
    const D = DEPTH.overlay;
    this.add.rectangle(0, 0, W, H, 0x000000, 0.5).setOrigin(0).setScrollFactor(0).setDepth(D);
    this.add.rectangle(W / 2, H / 2, 300, 160, 0x1e1e37, 0.95).setStrokeStyle(2, 0xd2d2e6).setScrollFactor(0).setDepth(D);
    const row = (dy, font, s, color) => shadowText(this, W / 2, H / 2 + dy, font, s, color).setOrigin(0.5)
      .setScrollFactor(0).setDepth(D + 1);
    row(-46, "gold24", t(won ? "web.mirror_win" : "web.mirror_lose"), won ? ORO : 0xff5a5a);
    row(-16, "gold16", this.waveLabel());
    row(4, "gold16", t("stats.equations", { v: this.solvedBefore + this.solvedCount }));
    row(24, "gold16", `${t("web.geometry_time")}: ${formatDuration(this.playTime)}`);
    if (!won) row(44, "gold12", t("web.tower_retry"));
    this.time.delayedCall(END_PAUSE, () => {
      row(62, "gold12", t(this.controls.isTouch ? "web.restart_touch" : "web.geometry_again"));
      this.gameState = "lost";   // da qui R o un click ricominciano (input.js)
    });
  }
}
