import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H, DEPTH, CONTACT_DPS, VIOLA } from "../config/settings.js";
import { t } from "../core/i18n.js";
import { shadowText, shadedBall, formatDuration, overlaps } from "../core/utils.js";
import { valueLabel } from "../ui/valueLabel.js";
import { newMirrorRun } from "../core/run.js";
import { getProfile } from "../core/profile.js";
import { mirrorEquation } from "../math/generators.js";
import Frac from "../math/fraction.js";
import MathEnemy from "../entities/enemies/MathEnemy.js";
import EnemyShot from "../entities/EnemyShot.js";
import Skeleton from "../entities/enemies/Skeleton.js";
import NavGrid from "../core/navGrid.js";
import BaseLevelScene from "./BaseLevelScene.js";

// Modalita' Specchio (solo web): "ragiona al contrario".
// Cinque fasi, ognuna coi suoi proiettili. Si parte come una partita normale; risolte QUOTA
// equazioni i proiettili cambiano e il + puo' togliere, il × dividere. Le equazioni
// sparano: con una vita sola, se ti colpiscono troppo la partita e' persa e niente
// classifica. Chi completa la quinta fase entra nella classifica a tempo.
// Ogni minuto esce da terra uno scheletro con un'equazione in testa che ti viene addosso.
const MAP = "Specchio_map";      // tools/make_mirror_map.py
const QUOTA = 4;                 // equazioni da risolvere per passare alla fase dopo
const F = (n, d) => new Frac(n, d);
// tag: il proiettile che rappresenta la fase nella barra dell'HUD
// ring: colore dell'anello del proiettile scelto (selettore, barra delle fasi, schermata del
// cambio): ogni tipo di proiettile ha il suo, quelli normali il rosa delle altre modalita'
// (la terza fase torna a quello della prima)
const RING = { int: VIOLA, neg: 0xff9f1c, frac: 0xffd23f, negFrac: 0xb388ff };
const PHASES = [
  { tag: 1, values: [1, 2, 3, 5], gen: "int", ring: RING.int },
  { tag: -1, values: [-1, -2, -3, -5], gen: "int", ring: RING.neg },
  { tag: 1, values: [1, 2, 3, 5], gen: "int", ring: RING.int },
  { tag: F(1, 2), values: [1, F(1, 2), F(1, 3), F(1, 5)], gen: "frac", ring: RING.frac },
  { tag: F(-1, 2), values: [-1, F(-1, 2), F(-1, 3), F(-1, 5)], gen: "frac", ring: RING.negFrac },
];
const FRAC_BULLET_RADIUS = 9;    // colpi piu' grossi nelle fasi con le frazioni: ci stanno impilate

// colpi delle equazioni
const FIRE_MIN = 3;              // s tra un colpo e il successivo (a caso tra min e max)
const FIRE_MAX = 5;
const FIRE_FIRST = [1.5, 3.5];   // s prima del primo colpo di un'equazione appena comparsa
const RATE_STEP = 0.85;          // a ogni fase si spara un po' piu' spesso
const SHOT_SPEED = 95;           // px/s, +SHOT_SPEED_STEP a ogni fase
const SHOT_SPEED_STEP = 8;
const SHOT_DAMAGE = 125;         // 4 colpi su 500 HP
const INVULN = 0.5;              // s di invulnerabilita' dopo un colpo
const BOB_SPEED = [26, 40];      // px/s delle equazioni che vanno su e giu' sopra l'acqua
const BOB_MARGIN = 30;           // px dal bordo dello stagno dove rimbalzano

// scheletri: uno ogni SKELETON_EVERY secondi di gioco (?skeleton=10 nell'URL per provarli)
const SKELETON_EVERY = Number(new URLSearchParams(window.location.search).get("skeleton")) || 60;
const SKELETON_MAX = 3;

// schermata del cambio di proiettili
const BANNER_FLIP_MS = 700;      // i proiettili vecchi si girano nei nuovi
const BANNER_CLICK_MS = 1300;    // da qui si puo' chiudere con un click
const BANNER_AUTO_MS = 5000;     // poi si chiude da sola
const END_FADE_MS = 900;

// HUD in alto al centro: cronometro, una pallina per fase collegate da una linea, "Fase 3/5"
const HUD_W = 172;
const HUD_TOP = 4;
const HUD_H = 68;
const CHIP_Y = 45;               // centro delle palline delle fasi
const CHIP_GAP = 30;
const CHIP_R = 9;                // fasi passate e future
const CHIP_NOW_R = 11;           // fase in corso, con l'anello viola che respira
const CHIP_DONE = 0x2e8b3a;
const CHIP_NOW = 0xebebeb;
const CHIP_NEXT = 0x5a5a72;
const CAPTION_Y = 63;

export default class MirrorScene extends BaseLevelScene {
  constructor() {
    super("Mirror");
  }

  init() {
    this.run = newMirrorRun(getProfile().skin);
  }

  create() {
    const L = this.createMap(MAP);
    // ogni equazione va su e giu' sopra il suo stagno
    this.spawnPoints = L.enemies.map((p, i) => ({ x: p.x, y: p.y, pool: L.pools[i] }));
    this.skeletonSpawns = L.spawns;
    this.createCommon(L, { hud: { coins: false } });
    // gli scheletri girano attorno a muri e acqua come il player (piedi larghi 12 px)
    this.nav = new NavGrid(this.mapW, this.mapH, this.playerObstacles, { cell: 8, pad: 6 });
    this.skeletonT = 0;

    this.phase = 0;
    this.phaseSolved = 0;
    this.totalSolved = 0;
    this.shots = [];
    this.invuln = 0;
    this.deathTimer = 0;
    this.banner = null;
    this.phaseDone = false;

    // HUD: un riquadro in alto al centro con cronometro, fasi e "Fase 3/5"
    const left = W / 2 - HUD_W / 2;
    this.add.graphics().setScrollFactor(0).setDepth(DEPTH.hud - 1)
      .fillStyle(0x000000, 0.45).fillRoundedRect(left, HUD_TOP, HUD_W, HUD_H, 6)
      .lineStyle(1, 0xffffff, 0.35).strokeRoundedRect(left + 0.5, HUD_TOP + 0.5, HUD_W - 1, HUD_H - 1, 6);
    this.timerText = shadowText(this, W / 2, HUD_TOP + 3, "gold24", "0:00").setOrigin(0.5, 0)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    this.phaseLine = this.add.graphics().setScrollFactor(0).setDepth(DEPTH.hud - 0.5);
    this.phaseChips = [];
    this.phaseRing = this.add.circle(0, CHIP_Y, CHIP_NOW_R + 2)
      .setScrollFactor(0).setDepth(DEPTH.hud + 0.2);
    this.phaseCaption = shadowText(this, W / 2, CAPTION_Y, "gold10", "").setOrigin(0.5)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    this.blip = this.sound.add("blip_sfx", { volume: 0.35 });
    this.drawPhaseBar();

    this.enemies = this.spawnPoints.map((p) => this.spawnAt(p));
    // uscendo (pausa -> menu) durante la schermata del cambio: via gli ascoltatori del click
    this.events.once("shutdown", () => {
      if (!this.banner) return;
      this.input.off("pointerdown", this.banner.close);
      this.input.keyboard?.off("keydown", this.banner.close);
      this.banner = null;
    });
  }

  // --- HUD ---

  phaseX(i) {
    return W / 2 + (i - (PHASES.length - 1) / 2) * CHIP_GAP;
  }

  /** una pallina per fase col suo proiettile: passate verdi, quella in corso chiara (piu'
   *  grande, anello del colore dei suoi proiettili), le future scure col "?".
   *  pop: la fase in corso entra con un rimbalzo */
  drawPhaseBar(pop = false) {
    for (const c of this.phaseChips) { c.ball.destroy(); c.label.destroy(); }
    const fixed = (o, d = 0) => o.setScrollFactor(0).setDepth(DEPTH.hud + d);
    // la linea che le collega: verde fino alla fase in corso
    const g = this.phaseLine.clear();
    for (let i = 0; i < PHASES.length - 1; i++) {
      const done = i < this.phase;
      g.lineStyle(2, done ? CHIP_DONE : 0x6a6a80, done ? 1 : 0.6)
        .lineBetween(this.phaseX(i), CHIP_Y, this.phaseX(i + 1), CHIP_Y);
    }
    this.phaseChips = PHASES.map((p, i) => {
      const x = this.phaseX(i);
      const now = i === this.phase;
      const [key, r, color] = i < this.phase ? ["mirror_chip_done", CHIP_R, CHIP_DONE]
        : now ? ["mirror_chip_now", CHIP_NOW_R, CHIP_NOW] : ["mirror_chip_next", CHIP_R, CHIP_NEXT];
      const ball = fixed(this.add.image(x, CHIP_Y, shadedBall(this, key, r, color)));
      const label = fixed(i > this.phase
        ? this.add.bitmapText(x, CHIP_Y, "gold12", "?").setOrigin(0.5).setTint(0xdcdcf0)
        : valueLabel(this, x, CHIP_Y, p.tag, { maxW: r * 2 - 2, color: now ? 0x000000 : 0xffffff }), 0.1);
      return { ball, label };
    });
    this.phaseRing.setX(this.phaseX(this.phase)).setStrokeStyle(2, PHASES[this.phase].ring);
    this.run.ringColor = PHASES[this.phase].ring; // anello del selettore (Hud)
    this.phaseCaption.setText(t("web.mirror_progress", { p: this.phase + 1, n: PHASES.length }));
    if (!pop) return;
    const c = this.phaseChips[this.phase];
    this.tweens.add({ targets: [c.ball, c.label, this.phaseRing], scale: { from: 0.3, to: 1 }, duration: 400, ease: "Back.Out" });
    for (const o of [this.phaseCaption.main, this.phaseCaption.shadow]) {
      this.tweens.add({ targets: o, scale: { from: 1.5, to: 1 }, duration: 300, ease: "Back.Out" });
    }
  }

  /** l'anello della fase in corso respira */
  updatePhaseRing(time) {
    const k = (Math.sin(time / 220) + 1) / 2;
    this.phaseRing.setRadius(CHIP_NOW_R + 2 + Math.round(k)).setAlpha(0.6 + 0.4 * k);
  }

  bulletOptions() {
    return PHASES[this.phase].gen === "frac" ? { radius: FRAC_BULLET_RADIUS } : {};
  }

  // --- equazioni ---

  get fireRate() {
    return Math.pow(RATE_STEP, this.phase);
  }

  spawnAt(home) {
    const pool = home.pool;
    const y = Phaser.Math.Between(pool.y + BOB_MARGIN, pool.y + pool.height - BOB_MARGIN);
    const e = new MathEnemy(this, home.x, y, mirrorEquation(PHASES[this.phase].gen), 2);
    e.home = home;
    e.phase = this.phase;
    e.vy = Phaser.Math.Between(...BOB_SPEED) * (Math.random() < 0.5 ? -1 : 1);
    e.fireT = Phaser.Math.FloatBetween(...FIRE_FIRST);
    return e;
  }

  /** su e giu' tra i bordi dello stagno: sparano da angolazioni sempre diverse */
  updateBobbing(dt) {
    for (const e of this.enemies) {
      if (e.isSkeleton || e.solved || e.dead) continue;
      const pool = e.home.pool;
      const top = pool.y + BOB_MARGIN;
      const bottom = pool.y + pool.height - BOB_MARGIN;
      e.y += e.vy * dt;
      if (e.y < top) { e.y = top; e.vy = Math.abs(e.vy); }
      if (e.y > bottom) { e.y = bottom; e.vy = -Math.abs(e.vy); }
      e.place();
    }
  }

  /** ogni equazione spara verso il player a intervalli casuali, senza preavviso */
  updateShooters(dt) {
    const p = this.player;
    for (const e of this.enemies) {
      if (e.isSkeleton || e.solved || e.dead) continue;
      e.fireT -= dt;
      if (e.fireT > 0) continue;
      e.fireT = Phaser.Math.FloatBetween(FIRE_MIN, FIRE_MAX) * this.fireRate;
      if (p.isDead) continue;
      const c = p.center;
      this.shots.push(new EnemyShot(this, e.x, e.y, c.x, c.y, SHOT_SPEED + SHOT_SPEED_STEP * this.phase));
    }
  }

  updateShots(dt) {
    const p = this.player;
    this.invuln = Math.max(0, this.invuln - dt);
    for (const s of this.shots) {
      s.update(dt);
      const outside = s.x < -16 || s.y < -16 || s.x > this.mapW + 16 || s.y > this.mapH + 16;
      if (outside || this.obstacles.some((o) => overlaps(s.rect, o))) {
        s.destroy();
        continue;
      }
      if (p.isDead || !overlaps(s.rect, p.hitbox)) continue;
      s.destroy();
      this.hurtPlayer(SHOT_DAMAGE, s.x, s.y);
    }
    this.shots = this.shots.filter((s) => !s.dead);
  }

  /** colpo al player (proiettile o spada): lampo rosso e mezzo secondo di invulnerabilita' */
  hurtPlayer(damage, x, y) {
    const p = this.player;
    if (p.isDead || this.invuln > 0 || this.gameState !== "play") return;
    this.invuln = INVULN;
    this.run.hp -= damage;
    this.popSound.play();
    this.popFx.setParticleTint(0xff3c3c);
    this.popFx.explode(8, x, y);
    this.cameras.main.shake(120, 0.006);
    p.sprite.setTint(0xff6060);
    this.time.delayedCall(140, () => p.sprite.clearTint());
  }

  // --- scheletri ---

  /** piedi del player: il bersaglio degli scheletri */
  get playerFeet() {
    const hb = this.player.hitbox;
    return { x: hb.centerX, y: hb.bottom - 1 };
  }

  updateSkeletons(dt) {
    this.skeletonT += dt;
    const alive = this.enemies.filter((e) => e.isSkeleton && !e.solved).length;
    if (this.skeletonT >= SKELETON_EVERY) {
      this.skeletonT = 0;
      if (alive < SKELETON_MAX) this.spawnSkeleton();
    }
    const feet = this.playerFeet;
    this.nav.setTarget(feet.x, feet.y);
    const canHit = !this.player.isDead;
    for (const e of this.enemies) if (e.isSkeleton && !e.dead) e.update(dt, feet, canHit);
  }

  /** esce da terra nel punto piu' lontano dal player */
  spawnSkeleton() {
    const feet = this.playerFeet;
    const far = (p) => Math.hypot(p.x - feet.x, p.y - feet.y);
    const at = this.skeletonSpawns.reduce((a, b) => (far(b) > far(a) ? b : a));
    const sk = new Skeleton(this, at.x, at.y, mirrorEquation(PHASES[this.phase].gen));
    sk.phase = this.phase;
    this.enemies.push(sk);
    this.debrisFx.explode(12, at.x, at.y);
    this.blip.play();
  }

  /** a contatto fanno male solo le equazioni (lo scheletro colpisce con la spada) */
  applyContactDamage(dt) {
    if (this.player.isDead) return;
    const n = this.enemies.filter((e) => !e.isSkeleton && !e.solved && overlaps(e.hitbox, this.player.hitbox)).length;
    this.run.hp -= CONTACT_DPS * dt * n;
  }

  /** colpo che risolve un'equazione: conta subito, non quando sparisce */
  onBulletHit(bullet, enemy) {
    if (!enemy.solved || enemy.counted || enemy.phase !== this.phase || this.gameState !== "play") return;
    enemy.counted = true;
    this.phaseSolved++;
    this.totalSolved++;
    this.floatingText({ x: enemy.x, y: enemy.y - 10 }, "+1", 0xffd700);
    // il cambio di fase ripulisce il campo: lo si fa a fine updateBullets, non a meta' giro
    if (this.phaseSolved >= QUOTA) this.phaseDone = true;
  }

  /** equazione sparita: un'altra al suo posto, se la fase e' ancora quella */
  onEnemySolved(enemy) {
    this.debrisFx.explode(8, enemy.x, enemy.y);
    if (!enemy.isSkeleton && this.gameState === "play" && enemy.phase === this.phase) {
      this.enemies.push(this.spawnAt(enemy.home));
    }
  }

  // --- cambio di fase ---

  clearField() {
    for (const b of this.bullets) b.destroy();
    for (const s of this.shots) s.destroy();
    // gli scheletri restano (con un'equazione nuova a fine schermata), le equazioni no
    for (const e of this.enemies) {
      if (e.dead || e.isSkeleton) continue;
      this.debrisFx.explode(8, e.x, e.y);
      e.dead = true;
      e.destroy();
    }
    this.bullets = [];
    this.shots = [];
    this.enemies = this.enemies.filter((e) => e.isSkeleton && !e.dead);
  }

  /** campo ripulito, partita ferma e schermata "I PROIETTILI CAMBIANO!" */
  startPhaseChange() {
    this.gameState = "phase";
    this.charging = { add: null, sub: null };
    this.controls.reset();
    this.aimDots.clear();
    this.clearField();
    this.blip.play();
    this.cameras.main.flash(250, 255, 255, 255);

    const from = PHASES[this.phase];
    const to = PHASES[this.phase + 1];
    const D = DEPTH.overlay;
    const fixed = (o) => o.setScrollFactor(0).setDepth(D);
    const objs = [];
    const keep = (o) => { objs.push(o); return o; };
    keep(fixed(this.add.rectangle(0, 0, W, H, 0x000000, 0.7).setOrigin(0)));
    const title = shadowText(this, W / 2, 80, "gold24", t("web.mirror_change"), 0xffd700).setOrigin(0.5)
      .setScrollFactor(0).setDepth(D);
    keep(title.main);
    keep(title.shadow);
    for (const o of [title.main, title.shadow]) {
      this.tweens.add({ targets: o, scale: { from: 0.3, to: 1 }, duration: 350, ease: "Back.Out" });
    }

    // i proiettili della fase vecchia, che si girano in quelli nuovi
    const n = to.values.length;
    // frazioni impilate (valueLabel): "-1/2" su una riga e rimpicciolito non si leggeva
    const labelOpts = { font: "gold24", fracFont: "trebuc16", maxW: 28 };
    const balls = to.values.map((v, i) => {
      const x = W / 2 + (i - (n - 1) / 2) * 48;
      const y = H / 2;
      const ring = keep(fixed(this.add.circle(x, y, 19).setStrokeStyle(2, from.ring)));
      const ball = keep(fixed(this.add.image(x, y, shadedBall(this, "ball_mirror", 17, 0xebebeb))));
      const oldLabel = keep(fixed(valueLabel(this, x, y, from.values[i] ?? "", { ...labelOpts, color: 0x000000 })));
      const newLabel = keep(fixed(valueLabel(this, x, y, v, { ...labelOpts, color: 0x000000 }))).setVisible(false);
      return { ring, ball, oldLabel, newLabel };
    });
    this.time.delayedCall(BANNER_FLIP_MS, () => {
      if (!this.banner) return;
      this.blip.play();
      // ogni pallina si chiude di taglio e si riapre col valore nuovo e l'anello del suo colore
      balls.forEach((b, i) => {
        this.tweens.add({
          targets: [b.ring, b.ball, b.oldLabel], scaleX: 0, duration: 140, delay: i * 90,
          onComplete: () => {
            b.oldLabel.setVisible(false);
            b.ring.setStrokeStyle(2, to.ring);
            const s = b.newLabel.scaleY; // gli interi troppo larghi sono gia' rimpiccioliti
            b.newLabel.setVisible(true).scaleX = 0;
            this.tweens.add({ targets: [b.ring, b.ball], scaleX: 1, duration: 140 });
            this.tweens.add({ targets: b.newLabel, scaleX: s, duration: 140 });
          },
        });
      });
    });
    const click = keep(fixed(this.add.bitmapText(W / 2, H - 40, "gold12", t(this.controls.isTouch ? "web.continue_touch" : "web.mirror_click"))
      .setOrigin(0.5).setTint(0xaaaaaa).setAlpha(0)));
    this.tweens.add({ targets: click, alpha: 1, duration: 300, delay: BANNER_CLICK_MS });

    const close = (e) => {
      if (e?.key === "Escape") return; // Esc apre la pausa, non chiude la schermata
      if (!this.banner || this.time.now - this.banner.start < BANNER_CLICK_MS || this.pauseOpen) return;
      this.endPhaseChange();
    };
    this.input.on("pointerdown", close);
    this.input.keyboard?.on("keydown", close);
    this.banner = { objs, close, start: this.time.now, auto: this.time.delayedCall(BANNER_AUTO_MS, () => this.endPhaseChange()) };
  }

  /** chiude la schermata: proiettili nuovi, equazioni nuove, si riparte */
  endPhaseChange() {
    const b = this.banner;
    if (!b) return;
    this.banner = null;
    b.auto.remove(false);
    this.input.off("pointerdown", b.close);
    this.input.keyboard?.off("keydown", b.close);
    for (const o of b.objs) o.destroy();

    this.phase++;
    this.phaseSolved = 0;
    const run = this.run;
    run.values = [...PHASES[this.phase].values];
    run.valueIndex = Math.min(run.valueIndex, run.values.length - 1);
    this.controls.reset();
    this.drawPhaseBar(true);
    for (const e of this.enemies) {
      e.setExpr(mirrorEquation(PHASES[this.phase].gen));
      e.phase = this.phase;
    }
    this.enemies.push(...this.spawnPoints.map((p) => this.spawnAt(p)));
    this.gameState = "play";
  }

  // --- ciclo ---

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.hud.update(dt, this.input.activePointer);
    this.updatePhaseRing(time);
    if (this.gameState !== "play") return;
    this.elapsed += dt;
    this.timerText.setText(formatDuration(this.elapsed));

    const c = this.player.center;
    this.player.update(dt, this.controls.getMove(), this.controls.getAim(c), this.playerObstacles);
    this.controls.update(false);
    this.updateCharge(dt);
    this.updateBullets(dt);
    if (this.phaseDone) {
      this.phaseDone = false;
      if (this.phase === PHASES.length - 1) this.finish(true);
      else this.startPhaseChange();
      return;
    }
    for (const e of this.enemies) if (!e.isSkeleton) e.update(dt);
    this.updateBobbing(dt);
    this.updateSkeletons(dt);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.updateShooters(dt);
    this.updateShots(dt);
    this.applyContactDamage(dt);
    this.checkDeath(dt);
    if (this.gameState !== "play") return;

    this.drawHpBar();
    this.drawAimDots();
  }

  /** una vita sola: finita l'animazione della morte la partita e' persa */
  checkDeath(dt) {
    const p = this.player;
    const run = this.run;
    if (!p.isDead) {
      if (run.hp > 0) return;
      run.hp = 0;
      p.startDeath();
      this.deathTimer = 0;
      this.hud.blinkHeart(0);
      return;
    }
    this.deathTimer += dt;
    if (this.deathTimer >= 2) {
      run.lives = 0;
      this.finish(false);
    }
  }

  /** "VITTORIA!" o "SCONFITTA", dissolvenza, statistiche (la classifica solo se vinta) */
  finish(won) {
    if (this.gameState === "over") return;
    this.gameState = "over";
    this.hpBar.clear();
    this.aimDots.clear();
    for (const s of this.shots) s.destroy();
    this.shots = [];
    const seconds = this.elapsed;
    const msg = shadowText(this, W / 2, H / 2, "gold32", t(won ? "web.mirror_win" : "web.mirror_lose"), won ? 0xffd700 : 0xff4040)
      .setOrigin(0.5).setScrollFactor(0).setDepth(DEPTH.overlay);
    for (const o of [msg.main, msg.shadow]) {
      this.tweens.add({ targets: o, scale: { from: 0.3, to: 1 }, duration: 350, ease: "Back.Out" });
    }
    this.time.delayedCall(1000, () => {
      this.cameras.main.fadeOut(END_FADE_MS);
      this.cameras.main.once("camerafadeoutcomplete", () => {
        this.scene.start("Stats", {
          mode: "mirror", won, seconds, phase: this.phase + 1, phases: PHASES.length, solved: this.totalSolved,
        });
      });
    });
  }
}
