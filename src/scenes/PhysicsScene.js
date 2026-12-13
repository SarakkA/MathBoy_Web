import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H, DEPTH, VIOLA } from "../config/settings.js";
import { ROUNDS, physicsDeck } from "../config/physics.js";
import { t } from "../core/i18n.js";
import { shadowText, shadedBall, formatDuration } from "../core/utils.js";
import { newPhysicsRun } from "../core/run.js";
import { getProfile } from "../core/profile.js";
import { PhysicsEquation, formulaTargets } from "../math/physics.js";
import PhysicsEnemy from "../entities/enemies/PhysicsEnemy.js";
import MathText from "../ui/mathText.js";
import { valueLabel } from "../ui/valueLabel.js";
import BaseLevelScene from "./BaseLevelScene.js";
import { changeScene } from "../ui/transitions.js";

// mappa, caduta e striscia rossa sono quelle del Parametrico del desktop (letterale_state.py)
const MAP = "Letterale_map";
const ENEMY_SPEED = 28;        // px/s di caduta
const DEADLINE_OFFSET = 20;    // la striscia rossa sta 20 px sopra il fondo della mappa
const STRIP_H = 10;
const SPAWN_MARGIN = 45;       // dai muri laterali: le formule sono larghe

const QUOTA = 4;               // formule da risolvere per passare alla manche dopo
const SPAWN_START = 8;         // s tra una formula e l'altra nella prima manche...
const SPAWN_END = 5;           // ...e nell'ultima
const SPAWN_FIRST = 0.5;       // s prima della prima formula di ogni manche
const ROUND_END = 1.6;         // s per vedere l'ultima formula risolta prima del cambio

const BANNER_CLICK_MS = 700;   // da qui la schermata di inizio manche si chiude con un click

// per provare una manche senza rifare le precedenti: ?round=5 nell'URL (non vale in classifica)
const FIRST_ROUND = Phaser.Math.Clamp(
  (Number(new URLSearchParams(window.location.search).get("round")) || 1) - 1, 0, ROUNDS.length - 1);

/** Modalita' Fisica (solo web): le formule piu' famose cadono dall'alto e si gira ognuna fino
 *  a isolare la lettera gialla (la formula inversa). Si gioca a manche, una per argomento
 *  (config/physics.js): ognuna ha le sue formule e, come proiettili, le loro lettere.
 *  Una formula che tocca la striscia rossa costa una vita (3 in tutto); chi finisce tutte
 *  le manche entra nella classifica a tempo. */
export default class PhysicsScene extends BaseLevelScene {
  constructor() {
    super("Physics");
  }

  init() {
    this.run = newPhysicsRun(getProfile().skin);
    this.run.values = [...ROUNDS[FIRST_ROUND].values]; // gia' pronti quando nasce il selettore
  }

  create() {
    const L = this.createMap(MAP);
    this.createCommon(L, { hud: { coins: false } });
    this.computePlayBounds();
    this.deadline = this.mapH - DEADLINE_OFFSET;
    this.strip = this.add.graphics().setDepth(DEPTH.floor);
    this.blip = this.sound.add("blip_sfx", { volume: 0.35 });

    this.totalSolved = 0;
    this.banner = null;

    // HUD in alto al centro: manche, formule risolte e cronometro
    this.hudBox = this.add.graphics().setScrollFactor(0).setDepth(DEPTH.hud - 1);
    this.roundText = shadowText(this, W / 2, 13, "gold12", "").setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH.hud);
    this.progressText = shadowText(this, W / 2, 28, "gold12", "").setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH.hud);

    this.startRound(FIRST_ROUND);
    // uscendo (pausa -> menu) durante la schermata di inizio manche: via gli ascoltatori
    this.events.once("shutdown", () => {
      if (this.banner) this.removeBannerInput();
      this.banner = null;
    });
  }

  /** zona di spawn tra le pareti laterali (compute_play_bounds): si ignorano i muri
   *  larghi (il pavimento sotto la striscia) e quelli nella parte bassa della mappa */
  computePlayBounds() {
    let minX = 0;
    let maxX = this.mapW;
    for (const o of this.obstacles) {
      if (o.width >= this.mapW * 0.5 || o.y > this.mapH * 0.6) continue;
      if (o.centerX < this.mapW / 2) minX = Math.max(minX, o.right);
      else maxX = Math.min(maxX, o.x);
    }
    this.playMinX = Math.floor(minX + SPAWN_MARGIN);
    this.playMaxX = Math.floor(maxX - SPAWN_MARGIN);
  }

  // --- manche ---

  startRound(i) {
    this.round = i;
    this.solvedCount = 0;
    this.roundEndT = null; // s che mancano al cambio, dopo l'ultima formula risolta
    this.deck = physicsDeck(ROUNDS[i]);
    const k = ROUNDS.length > 1 ? i / (ROUNDS.length - 1) : 0;
    this.spawnInterval = SPAWN_START + (SPAWN_END - SPAWN_START) * k;
    this.spawnTimer = this.spawnInterval - SPAWN_FIRST;
    this.run.values = [...ROUNDS[i].values];
    this.run.valueIndex = 0;
    this.updateHudText();
    this.openBanner();
  }

  roundTitle(i) {
    return `${t("web.physics_round", { p: i + 1, n: ROUNDS.length })} - ${t(ROUNDS[i].title)}`;
  }

  updateHudText() {
    this.roundText.setText(this.roundTitle(this.round));
    const w = Math.ceil(Math.max(this.roundText.main.width, 90)) + 20;
    this.hudBox.clear()
      .fillStyle(0x000000, 0.45).fillRoundedRect(W / 2 - w / 2, 3, w, 34, 6)
      .lineStyle(1, 0xffffff, 0.35).strokeRoundedRect(W / 2 - w / 2 + 0.5, 3.5, w - 1, 33, 6);
    this.updateProgress();
  }

  /** il riquadro in alto sparisce dietro la schermata di inizio manche, che dice le stesse cose */
  showRoundHud(on) {
    for (const o of [this.hudBox, this.roundText, this.progressText]) o.setVisible(on);
  }

  updateProgress() {
    this.progressText.setText(`${this.solvedCount} / ${QUOTA}     ${formatDuration(this.elapsed)}`);
  }

  /** via formule e proiettili rimasti in campo */
  clearField() {
    for (const b of this.bullets) b.destroy();
    for (const e of this.enemies) {
      if (e.dead) continue;
      this.debrisFx.explode(8, e.x, e.y);
      e.dead = true;
      e.destroy();
    }
    this.bullets = [];
    this.enemies = [];
  }

  // --- schermata di inizio manche: argomento, formule e proiettili; si parte con un click ---

  openBanner() {
    this.gameState = "phase";
    this.charging = { add: null, sub: null };
    this.controls.reset();
    this.aimDots.clear();
    this.clearField();
    this.showRoundHud(false);

    const round = ROUNDS[this.round];
    const objs = [];
    // DEPTH.overlay copre l'HUD ma non il cursore
    const keep = (o, d = 0) => { objs.push(o.setScrollFactor(0).setDepth(DEPTH.overlay + d)); return o; };
    const label = (x, y, font, s, tint) => keep(this.add.bitmapText(x, y, font, s).setOrigin(0.5).setTint(tint), 1);
    keep(this.add.rectangle(0, 0, W, H, 0x000000, 0.8).setOrigin(0));
    label(W / 2, 30, "gold12", t("web.physics_round", { p: this.round + 1, n: ROUNDS.length }), 0xaaaaaa);
    const title = label(W / 2, 54, "gold32", t(round.title), 0xffd700);
    this.tweens.add({ targets: title, scale: { from: 0.3, to: 1 }, duration: 350, ease: "Back.Out" });

    // formule grandi il doppio: una colonna fino a 3, poi due
    const cols = round.formulas.length > 3 ? 2 : 1;
    const rows = Math.ceil(round.formulas.length / cols);
    round.formulas.forEach((f, i) => {
      const row = Math.floor(i / cols);
      const alone = cols === 2 && i === round.formulas.length - 1 && round.formulas.length % 2 === 1; // l'ultima, dispari, al centro
      const x = cols === 1 || alone ? W / 2 : W / 2 + (i % 2 === 0 ? -100 : 100);
      const y = 160 + (row - (rows - 1) / 2) * 54;
      const eq = PhysicsEquation.parse(f, formulaTargets(f)[0], round.values);
      keep(new MathText(this, x, y, { color: 0xffffff }).setValue(eq).setScale(2), 1);
    });

    // i proiettili della manche
    const n = round.values.length;
    round.values.forEach((v, i) => {
      const x = W / 2 + (i - (n - 1) / 2) * 44;
      const y = 266;
      keep(this.add.circle(x, y, 18).setStrokeStyle(2, VIOLA), 1);
      keep(this.add.image(x, y, shadedBall(this, "ball_physics", 16, 0xebebeb)), 2);
      keep(valueLabel(this, x, y, v, { font: "gold16", color: 0x000000 }), 3);
    });

    label(W / 2, 304, "gold12", t("web.physics_hint"), 0xffe14a);
    const click = label(W / 2, 332, "gold12", t(this.controls.isTouch ? "web.continue_touch" : "web.mirror_click"), 0xaaaaaa).setAlpha(0);
    this.tweens.add({ targets: click, alpha: 1, duration: 300, delay: BANNER_CLICK_MS });

    let ready = false;
    const timer = this.time.delayedCall(BANNER_CLICK_MS, () => { ready = true; });
    const close = (e) => {
      if (e?.key === "Escape") return; // Esc apre la pausa, non chiude la schermata
      if (ready && !this.pauseOpen) this.closeBanner();
    };
    this.banner = { objs, close, timer };
    this.input.on("pointerdown", close);
    this.input.keyboard?.on("keydown", close);
  }

  removeBannerInput() {
    this.banner.timer.remove(false);
    this.input.off("pointerdown", this.banner.close);
    this.input.keyboard?.off("keydown", this.banner.close);
  }

  closeBanner() {
    if (!this.banner) return;
    this.removeBannerInput();
    for (const o of this.banner.objs) o.destroy();
    this.banner = null;
    this.showRoundHud(true);
    this.blip.play();
    this.controls.reset();
    this.gameState = "play";
  }

  // --- formule ---

  /** una formula nuova, ma mai piu' di quante ne mancano per finire la manche */
  updateSpawn(dt) {
    this.spawnTimer += dt;
    if (this.spawnTimer < this.spawnInterval) return;
    const falling = this.enemies.filter((e) => !e.solved).length;
    if (falling >= QUOTA - this.solvedCount) return;
    this.spawnTimer = 0;
    const x = Phaser.Math.Between(this.playMinX, this.playMaxX);
    this.enemies.push(new PhysicsEnemy(this, x, -20, this.deck.next(), { speed: ENEMY_SPEED }));
  }

  /** la formula risolta conta subito, non quando sparisce */
  onBulletHit(bullet, enemy) {
    if (!enemy.solved || enemy.counted || this.gameState !== "play") return;
    enemy.counted = true;
    this.solvedCount++;
    this.totalSolved++;
    this.floatingText({ x: enemy.x, y: enemy.y - 16 }, "+1", 0xffd700);
    if (this.solvedCount >= QUOTA && this.roundEndT === null) this.roundEndT = ROUND_END;
  }

  /** niente monete: conta il tempo */
  onEnemySolved(enemy) {
    this.debrisFx.explode(8, enemy.x, enemy.y);
  }

  // --- ciclo ---

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.hud.update(dt, this.input.activePointer);
    this.drawStrip(time);
    if (this.gameState !== "play") return;

    const roundOver = this.roundEndT !== null; // manche finita: il tempo si ferma
    if (!roundOver) this.elapsed += dt;
    const c = this.player.center;
    this.player.update(dt, this.controls.getMove(), this.controls.getAim(c), this.playerObstacles);
    this.controls.update(false);
    this.updateCharge(dt);
    this.updateBullets(dt);
    for (const e of this.enemies) {
      e.update(dt);
      if (e.dead || e.solved || roundOver) continue; // risolta: si ferma
      e.y += e.speed * dt;
      e.place();
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.drawHpBar();
    this.drawAimDots();
    this.updateProgress();

    if (roundOver) {
      this.roundEndT -= dt;
      if (this.roundEndT > 0) return;
      if (this.round === ROUNDS.length - 1) this.finish(true);
      else this.startRound(this.round + 1);
      return;
    }
    this.updateSpawn(dt);
    this.checkMissed();
  }

  /** una formula non risolta che tocca la striscia rossa: via una vita (check_missed_enemies) */
  checkMissed() {
    for (const e of this.enemies) {
      if (e.solved || e.hitbox.bottom < this.deadline) continue;
      e.dead = true;
      e.destroy();
      this.hud.blinkHeart(this.run.lives - 1);
      this.run.lives -= 1;
      this.cameras.main.shake(120, 0.006);
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
    if (this.run.lives <= 0) this.finish(false);
  }

  /** "VITTORIA!" o "SCONFITTA", poi le statistiche (la classifica solo se vinta) */
  finish(won) {
    if (this.gameState === "over") return;
    this.gameState = "over";
    this.hpBar.clear();
    this.aimDots.clear();
    const seconds = this.elapsed;
    const msg = shadowText(this, W / 2, H / 2, "gold32", t(won ? "web.mirror_win" : "web.mirror_lose"), won ? 0xffd700 : 0xff4040)
      .setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH.overlay);
    for (const o of [msg.main, msg.shadow]) {
      this.tweens.add({ targets: o, scale: { from: 0.3, to: 1 }, duration: 350, ease: "Back.Out" });
    }
    this.time.delayedCall(1000, () => {
      changeScene(this, "Stats", {
        mode: "physics", won, seconds, phase: this.round + 1, phases: ROUNDS.length, solved: this.totalSolved,
        practice: FIRST_ROUND > 0,
      });
    });
  }

  /** striscia rossa che pulsa piano: il limite da non far oltrepassare (draw_world) */
  drawStrip(time) {
    const pulse = (Math.sin(time / 300) + 1) / 2;
    this.strip.clear()
      .fillStyle(0xff2828, (70 + 40 * pulse) / 255).fillRect(0, this.deadline, this.mapW, STRIP_H)
      .fillStyle(0xff3c3c, 220 / 255).fillRect(0, this.deadline, this.mapW, 2);
  }
}
