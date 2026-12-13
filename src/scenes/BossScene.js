import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H, DEPTH } from "../config/settings.js";
import { overlaps, shadowText } from "../core/utils.js";
import { t } from "../core/i18n.js";
import { applyChestEffect } from "../core/run.js";
import { bossEquation, bossWave } from "../math/generators.js";
import MathEnemy from "../entities/enemies/MathEnemy.js";
import Coin from "../entities/Coin.js";
import { floatingReward } from "../ui/floatingReward.js";
import LevelScene from "./LevelScene.js";

// movimento del boss: un otto lento attorno al punto di partenza
const SWAY_X = 110;
const SWAY_Y = 26;
const SWAY_SPEED = 0.45;     // rad/s

// ondate: la pausa conta solo quando in campo ne restano al massimo QUIET_MINIONS, cosi'
// c'e' tempo di risolvere un'ondata prima che arrivi la successiva
const FIRST_WAVE = 1.2;      // s dopo la comparsa
const WAVE_PAUSE = 5.5;      // s tra un'ondata e l'altra all'inizio...
const WAVE_PAUSE_MIN = 4.5;  // ...e al massimo della difficolta'
const QUIET_MINIONS = 3;
const CHARGE_TIME = 0.8;     // s di avviso prima di sputare
const MAX_MINIONS = 12;
const PATTERNS = ["ring", "fan", "spiral"];

// numeri sputati: volano spinti, rallentano, poi inseguono il player piano
const FLIGHT_TIME = 1.1;
const CHASE_SPEED = 20;
const REWARD_COINS = 6;

/** Stanza 4 del mondo Eqz: il BOSS.
 *  calm:   stanza vuota, il player va al baule e trova il proiettile "x";
 *  emerge: chiuso il dialogo la terra trema e sbuca l'equazione con la x da tutte e due le parti;
 *  fight:  il boss si muove a otto e sputa numeri a ondate (anello, ventaglio mirato, spirale),
 *          ognuna a tema: tutti uguali, opposti, multipli (generators.js, bossWave);
 *  won:    risolta l'equazione i numeri esplodono, piovono monete e si apre la porta. */
export default class BossScene extends LevelScene {
  constructor() {
    super("Boss");
  }

  create() {
    super.create();
    const L = this.cache.json.get(`map_${this.room.map}`);
    this.home = L.boss || { x: this.mapW / 2, y: this.mapH / 3 };
    this.phase = "calm";
    this.boss = null;
    this.bossT = 0;
    this.wave = 0;
    this.waveTimer = 0;
    this.spitting = false;
    this.spiral = null;

    // crepa nel terreno (comparsa) e alone rosso sotto il boss
    this.crack = this.add.ellipse(this.home.x, this.home.y + 10, 46, 14, 0x2a1a10, 0.75).setDepth(DEPTH.shadow - 0.5).setScale(0);
    this.aura = this.add.ellipse(0, 0, 10, 10, 0xff3030, 0).setDepth(DEPTH.shadow - 0.2);
    this.label = null;
    this.rumble = this.sound.add("pop_sfx", { volume: 0.18, rate: 0.45 });
  }

  // --- comparsa ---

  /** la terra trema, la crepa si allarga, poi l'equazione salta fuori (2,2 s in tutto) */
  startEmerge() {
    this.phase = "emerge";
    const p = this.player;
    p.lockFacing(this.home.x, this.home.y);
    this.cameras.main.shake(1400, 0.004);
    this.tweens.add({ targets: this.crack, scale: 1, duration: 1300, ease: "Quad.Out" });
    const rumble = this.time.addEvent({
      delay: 140, repeat: 8,
      callback: () => {
        this.rumble.play();
        this.debrisFx.explode(5, this.home.x + Phaser.Math.Between(-14, 14), this.home.y + 10);
      },
    });
    this.time.delayedCall(1350, () => {
      rumble.remove();
      this.spawnBoss();
    });
    this.time.delayedCall(2300, () => {
      p.locked = false;
      this.phase = "fight";
      this.waveTimer = WAVE_PAUSE - FIRST_WAVE; // la prima ondata arriva presto
    });
  }

  spawnBoss() {
    const { x, y } = this.home;
    this.cameras.main.flash(250, 255, 255, 255);
    this.cameras.main.shake(250, 0.01);
    this.debrisFx.explode(30, x, y + 8);
    this.boss = new MathEnemy(this, x, y, bossEquation(), 2, {
      textStyle: { color: 0x5a0a0a, intFont: "gold24", fracFont: "gold16" },
    });
    this.boss.home = { x, y };
    this.enemies.push(this.boss);
    // salta fuori dalla crepa
    this.boss.text.setScale(0);
    this.tweens.add({ targets: this.boss.text, scale: 1, duration: 550, ease: "Back.Out" });
    this.tweens.add({ targets: this.crack, alpha: 0, delay: 600, duration: 1500 });

    this.label = this.add.bitmapText(x, y - 22, "gold16", t("web.boss")).setOrigin(0.5).setTint(0xff4040)
      .setDepth(DEPTH.worldFx).setScale(0);
    this.tweens.add({ targets: this.label, scale: 1, duration: 400, delay: 250, ease: "Back.Out" });
  }

  // --- ondate ---

  get minions() {
    return this.enemies.filter((e) => e !== this.boss);
  }

  updateWaves(dt) {
    const b = this.boss;
    if (!b || b.solved) return;
    if (this.spiral) { this.updateSpiral(dt); return; }
    const pause = Math.max(WAVE_PAUSE_MIN, WAVE_PAUSE - this.wave * 0.12);
    // troppi numeri ancora vivi: la pausa resta ferma (riparte da dove era)
    if (this.minions.length > QUIET_MINIONS) {
      this.spitting = false;
      return;
    }
    this.waveTimer += dt;
    // avviso: l'alone diventa rosso acceso e il boss trema
    this.spitting = this.waveTimer >= pause - CHARGE_TIME;
    if (this.waveTimer < pause) return;
    if (this.minions.length >= MAX_MINIONS) { this.waveTimer = pause - 0.5; return; }
    this.waveTimer = 0;
    this.spitting = false;
    // tema dell'ondata (tutti uguali, opposti, multipli): vale anche per la spirale, che sputa piano
    this.nextMinion = bossWave(this.wave);
    const pattern = PATTERNS[this.wave % PATTERNS.length];
    if (pattern === "ring") this.ring();
    else if (pattern === "fan") this.fan();
    else this.spiral = { left: 8 + Math.min(4, this.wave >> 1), angle: Math.random() * Math.PI * 2, timer: 0 };
    this.wave++;
  }

  /** anello: tutti insieme in cerchio */
  ring() {
    const n = 6 + Math.min(4, this.wave >> 1);
    const off = Math.random() * Math.PI;
    for (let i = 0; i < n; i++) this.spit(off + (i / n) * Math.PI * 2, 85);
  }

  /** ventaglio mirato al player */
  fan() {
    const n = this.wave < 4 ? 3 : 5;
    const c = this.player.center;
    const base = Math.atan2(c.y - this.boss.y, c.x - this.boss.x);
    const spread = 0.32;
    for (let i = 0; i < n; i++) this.spit(base + (i - (n - 1) / 2) * spread, 105);
  }

  /** spirale: uno alla volta, girando */
  updateSpiral(dt) {
    const s = this.spiral;
    s.timer -= dt;
    if (s.timer > 0) return;
    s.timer = 0.18;
    this.spit(s.angle, 80);
    s.angle += 0.75;
    if (--s.left <= 0) this.spiral = null;
  }

  spit(angle, speed) {
    if (this.minions.length >= MAX_MINIONS) return;
    const b = this.boss;
    const x = b.x + Math.cos(angle) * 14;
    const y = b.y + Math.sin(angle) * 10;
    const m = new MathEnemy(this, x, y, this.nextMinion(), 1, { isMinion: true });
    m.vx = Math.cos(angle) * speed;
    m.vy = Math.sin(angle) * speed;
    m.flight = FLIGHT_TIME;
    m.text.setScale(0.3);
    this.tweens.add({ targets: m.text, scale: 1, duration: 200, ease: "Back.Out" });
    this.enemies.push(m);
    this.popSound.play();
  }

  updateMinions(dt) {
    const target = this.player.center;
    const minions = this.minions;
    for (const m of minions) {
      if (m.solved || m.dead) continue;
      if (m.flight > 0) {
        // volo: spinto fuori dal boss, rallenta; contro un muro si ferma e inizia a inseguire
        m.flight -= dt;
        const k = Math.pow(0.12, dt); // frenata
        m.vx *= k;
        m.vy *= k;
        const ox = m.x;
        const oy = m.y;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.place();
        if (this.obstacles.some((o) => overlaps(m.hitbox, o))) {
          m.x = ox; m.y = oy; m.place();
          m.flight = 0;
        }
        if (m.flight <= 0) m.speed = CHASE_SPEED;
      } else {
        m.chase(dt, target, minions, this.obstacles);
      }
    }
  }

  // --- boss ---

  updateBoss(dt) {
    const b = this.boss;
    if (!b || b.dead) return;
    if (!b.solved && this.phase === "fight") {
      this.bossT += dt;
      const a = this.bossT * SWAY_SPEED;
      const shake = this.spitting ? Phaser.Math.FloatBetween(-1.5, 1.5) : 0;
      b.x = b.home.x + SWAY_X * Math.sin(a) + shake;
      b.y = b.home.y + SWAY_Y * Math.sin(2 * a);
      b.place();
    }
    // alone rosso: respira piano, si accende quando sta per sputare
    const pulse = (Math.sin(this.time.now / 180) + 1) / 2;
    const alpha = b.solved ? 0 : this.spitting ? 0.35 + 0.3 * pulse : 0.14 + 0.08 * pulse;
    const w = b.hitbox.width + 18 + (this.spitting ? 8 * pulse : 0);
    this.aura.setPosition(b.x, b.y + b.text.textH / 2 + 4).setSize(w, 10).setAlpha(alpha);
    this.label?.setPosition(Math.round(b.x), Math.round(b.y - b.text.textH / 2 - 12)).setVisible(!b.solved);
  }

  /** chi sparisce: il boss chiude la stanza, i numeri lasciano solo le briciole */
  onEnemySolved(enemy) {
    this.debrisFx.explode(8, enemy.x, enemy.y);
    if (enemy !== this.boss) return;
    this.win(enemy);
  }

  win(boss) {
    this.phase = "won";
    this.cameras.main.shake(400, 0.012);
    this.cameras.main.flash(300, 255, 255, 255);
    this.debrisFx.explode(40, boss.x, boss.y);
    this.aura.setVisible(false);
    this.label?.destroy();
    // i numeri rimasti scoppiano uno dopo l'altro
    this.minions.forEach((m, i) => {
      this.time.delayedCall(80 * i, () => {
        if (m.dead) return;
        m.dead = true;
        this.debrisFx.explode(8, m.x, m.y);
        this.popSound.play();
        m.destroy();
      });
    });
    // pioggia di monete in cerchio
    for (let i = 0; i < REWARD_COINS; i++) {
      const a = (i / REWARD_COINS) * Math.PI * 2;
      this.coins.push(new Coin(this, boss.x + Math.cos(a) * 22, boss.y + Math.sin(a) * 16, this.coinLifetime));
      this.run.coinsSpawned++;
    }
    const msg = shadowText(this, W / 2, H / 2 - 50, "gold32", t("web.boss_defeated"), 0xffd700)
      .setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH.overlay);
    for (const o of [msg.main, msg.shadow]) {
      this.tweens.add({ targets: o, scale: { from: 0.3, to: 1 }, duration: 450, ease: "Back.Out" });
      this.tweens.add({ targets: o, alpha: 0, delay: 2200, duration: 600 });
    }
  }

  // --- ciclo ---

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.hud.update(dt, this.input.activePointer);
    this.dialog.update(dt);
    if (this.gameState !== "play") return;
    this.elapsed += dt;
    const run = this.run;

    const c = this.player.center;
    this.player.update(dt, this.controls.getMove(), this.controls.getAim(c), this.playerObstacles);
    const nearChest = this.chest && !this.player.isDead && overlaps(this.player.hitbox, this.chest.area);
    this.controls.update(Boolean(nearChest || this.dialog.active));
    this.updateCharge(dt);

    // baule: proiettile "x"; chiuso il dialogo comincia la comparsa del boss
    if (this.chest) {
      this.chest.update(dt);
      if (this.chest.justOpened) {
        this.chest.justOpened = false;
        applyChestEffect(run, this.chest.config.effect);
        run.valueIndex = run.values.indexOf("x"); // gia' in mano, da provare subito
        this.openChestDialog(false);
        floatingReward(this, this.chest.center.x, this.chest.center.y, this.chest.config.icon);
      }
      if (this.phase === "calm" && this.chest.read && !this.dialog.active) this.startEmerge();
    }

    this.updateBullets(dt);
    this.updateWaves(dt);
    this.updateBoss(dt);
    this.updateMinions(dt);
    for (const e of this.enemies) e.update(dt);
    this.enemies = this.enemies.filter((e) => !e.dead);

    this.applyContactDamage(dt);
    this.checkDeath(dt);
    if (this.gameState !== "play") return;
    this.updateCoins(dt);

    // vinto: velocita' doppia e porta aperta, come a fine stanza
    if (this.phase === "won" && this.enemies.length === 0) {
      if (!this.rush) { this.rush = true; this.player.speed *= 2; }
      this.door.open();
    }
    if (this.door.touches(this.player.hitbox)) this.leaveRoom();

    this.drawHpBar();
    this.drawAimDots();
  }
}
