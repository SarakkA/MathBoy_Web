import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H, DEPTH, ORO } from "../config/settings.js";
import { t } from "../core/i18n.js";
import { shadowText, formatDuration, overlaps } from "../core/utils.js";
import { newGeometryRun } from "../core/run.js";
import { getProfile, addGeometryResult } from "../core/profile.js";
import { generateLines, clipLine, lineDistance, toNumber } from "../math/lines.js";
import LightBeam, { drawSlope } from "../ui/LightBeam.js";
import MathText from "../ui/mathText.js";
import MathEnemy from "../entities/enemies/MathEnemy.js";
import BaseLevelScene from "./BaseLevelScene.js";

// --- da regolare giocando ---
const LINES = 8;              // equazioni in una partita
const WARNING = 4;            // s fra la soluzione e il fascio
const ENEMY_SPEED = [22, 36]; // px/s
const BEAM_HALF = 24;         // px: meta' larghezza del fascio

const MAP = "Geometria_map";
const SIZE = 10;              // il piano va da -SIZE a SIZE
const UNIT = 40;              // px per unita'
const MARGIN = 80;            // px di prato attorno al piano
const PLANE = SIZE * UNIT * 2;
const ORIGIN = MARGIN + PLANE / 2;
const BEAM_CATCH = 0.45;      // s in cui il fascio si puo' prendere
const BEAM_TIME = 1.5;        // s prima che svanisca del tutto
const END_PAUSE = 800;        // ms prima di accettare "gioca ancora"
const GREY = 0xb4b4b4;

/** Modalita' di prova Geometria (solo web). Il player gira su un piano cartesiano da -10 a 10
 *  dove rimbalzano rette in forma implicita (math/lines.js). Risolta una retta rispetto a y
 *  partono WARNING secondi, poi lungo la retta passa un fascio di luce: chi c'e' sopra lo
 *  prende. Prima del fascio si vede solo y = mx + q, non la retta: dove mettersi lo dicono
 *  m e q. A fine partita contano i fasci presi e, a parita', il tempo. */
export default class GeometryScene extends BaseLevelScene {
  constructor() {
    super("Geometry");
  }

  init() {
    this.run = newGeometryRun(getProfile().skin);
  }

  /** con un worlds.js vecchio in cache la scena si carica la mappa da sola (come TrainingScene) */
  preload() {
    if (!this.cache.json.exists(`map_${MAP}`)) this.load.json(`map_${MAP}`, `assets/maps/${MAP}.json`);
    if (!this.textures.exists(`map_${MAP}`)) this.load.image(`map_${MAP}`, `assets/maps/${MAP}.png`);
  }

  create() {
    const L = this.createPlane();
    this.createCommon(L, {
      hud: { coins: false },
      handlers: {
        canRestart: () => this.gameState === "lost",
        onRestart: () => this.scene.restart(),
      },
    });
    this.beams = [];       // risolte: { m, q, t, state, label, ... }
    this.caught = 0;
    this.solvedCount = 0;
    this.resolved = 0;     // fasci gia' passati (presi o no)
    this.beamGfx = this.add.graphics().setDepth(DEPTH.floor + 2).setMask(this.planeMask);
    this.arrows = this.add.graphics().setScrollFactor(0).setDepth(DEPTH.hud - 2);
    this.blip = this.sound.add("blip_sfx", { volume: 0.25 });

    this.hudBox = this.add.graphics().setScrollFactor(0).setDepth(DEPTH.hud - 1);
    const text = (x, y, font) => shadowText(this, x, y, font, "").setOrigin(0.5, 0).setScrollFactor(0).setDepth(DEPTH.hud);
    this.timeText = text(W / 2, 6, "gold16");
    this.caughtText = shadowText(this, 12, 30, "gold12", "").setScrollFactor(0).setDepth(DEPTH.hud);
    this.leftText = shadowText(this, 12, 46, "gold12", "").setScrollFactor(0).setDepth(DEPTH.hud);
    this.hint = shadowText(this, W / 2, H - 20, "gold12", t("web.geometry_hint")).setOrigin(0.5, 0)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    this.tweens.add({ targets: [this.hint.main, this.hint.shadow], alpha: 0, delay: 7000, duration: 800 });
    this.updateCounters();

    for (const line of generateLines(LINES)) this.spawn(line);
  }

  // --- piano cartesiano ---

  toPlane(p) {
    return { x: (p.x - ORIGIN) / UNIT, y: (ORIGIN - p.y) / UNIT };
  }

  toWorld(x, y) {
    return { x: ORIGIN + x * UNIT, y: ORIGIN - y * UNIT };
  }

  /** mappa con griglia, assi e ostacoli (tools/make_geometry_map.py); qui solo i numeri */
  createPlane() {
    const L = this.createMap(MAP);
    const label = (x, y, s, font = "gold12") => shadowText(this, Math.round(x), Math.round(y), font, s).setOrigin(0.5).setDepth(DEPTH.floor).setAlpha(0.7);
    for (let i = -SIZE + 1; i < SIZE; i++) {
      if (i === 0) continue;
      label(ORIGIN + i * UNIT, ORIGIN + 12, String(i));
      label(ORIGIN - 13, ORIGIN - i * UNIT, String(i));
    }
    label(MARGIN + PLANE - 8, ORIGIN + 16, "x", "gold16");
    label(ORIGIN - 14, MARGIN + 10, "y", "gold16");
    // i fasci si fermano al bordo del piano
    this.planeMask = this.make.graphics({}, false).fillStyle(0xffffff).fillRect(MARGIN, MARGIN, PLANE, PLANE).createGeometryMask();
    return L;
  }

  // --- equazioni che rimbalzano ---

  spawn(line) {
    const lim = SIZE - 2;
    const room = new Phaser.Geom.Rectangle(0, 0, 170, 50);
    let p;
    do {
      p = this.toWorld(Phaser.Math.FloatBetween(-lim, lim), Phaser.Math.FloatBetween(-lim, lim));
      Phaser.Geom.Rectangle.CenterOn(room, p.x, p.y);
      // non addosso al player e non sopra staccionate e alberi
    } while (Math.hypot(p.x - ORIGIN, p.y - ORIGIN) < 3 * UNIT || this.obstacles.some((o) => overlaps(room, o)));
    const e = new MathEnemy(this, p.x, p.y, line, 1);
    e.startExpr = null;                   // niente precisione in questa prova
    const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
    const speed = Phaser.Math.FloatBetween(...ENEMY_SPEED);
    e.vx = Math.cos(angle) * speed;
    e.vy = Math.sin(angle) * speed;
    this.enemies.push(e);
  }

  /** rimbalzi su staccionate, alberi e bordo. La formula cambia larghezza a ogni colpo: se
   *  finisce su un ostacolo esce dal lato piu' vicino */
  moveEnemy(e, dt) {
    if (e.solved) return;
    const hw = e.hitbox.width / 2;
    const hh = e.hitbox.height / 2;
    const [a, b] = [MARGIN, MARGIN + PLANE];
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    for (const o of this.obstacles) {
      const px = hw + o.width / 2 - Math.abs(e.x - o.centerX);   // di quanto e' entrata
      const py = hh + o.height / 2 - Math.abs(e.y - o.centerY);
      if (px <= 0 || py <= 0) continue;
      if (px < py) {
        const side = e.x < o.centerX ? -1 : 1;
        e.x += side * px;
        e.vx = side * Math.abs(e.vx);
      } else {
        const side = e.y < o.centerY ? -1 : 1;
        e.y += side * py;
        e.vy = side * Math.abs(e.vy);
      }
    }
    if (e.x < a + hw) { e.x = a + hw; e.vx = Math.abs(e.vx); }
    if (e.x > b - hw) { e.x = b - hw; e.vx = -Math.abs(e.vx); }
    if (e.y < a + hh) { e.y = a + hh; e.vy = Math.abs(e.vy); }
    if (e.y > b - hh) { e.y = b - hh; e.vy = -Math.abs(e.vy); }
    e.place();
  }

  applyContactDamage() {}
  onEnemySolved(enemy) { this.debrisFx.explode(8, enemy.x, enemy.y); }

  // --- fasci ---

  onBulletHit(bullet, enemy) {
    if (!enemy.solved) return;
    const { m, q } = enemy.expr.line();
    const label = new MathText(this, 0, 0, { color: 0xffffff }).setValue(enemy.expr)
      .setScrollFactor(0).setDepth(DEPTH.hud);
    this.solvedCount++;
    this.beams.push({ m: toNumber(m), q: toNumber(q), t: 0, state: "warning", caught: false, label, sec: WARNING });
    this.updateCounters();
  }

  updateBeams(dt) {
    const g = this.beamGfx.clear();
    for (const b of this.beams) {
      b.t += dt;
      if (b.state === "warning") {
        const sec = Math.ceil(WARNING - b.t);
        if (sec !== b.sec && sec > 0) { b.sec = sec; this.blip.play(); }
        if (b.t < WARNING) continue;
        b.state = "beam";
        b.t = 0;
        b.label.destroy();
        const [p1, p2] = clipLine(b.m, b.q, SIZE).map(([x, y]) => this.toWorld(x, y));
        b.light = new LightBeam(this, p1, p2, { half: BEAM_HALF, life: BEAM_TIME, depth: DEPTH.floor + 1, mask: this.planeMask });
        this.cameras.main.shake(120, 0.0025);
        this.popSound.play();
      }
      this.tryCatch(b);
      this.drawBeam(g, b, dt);
      if (b.t >= BEAM_CATCH && !b.done) {
        b.done = true;
        this.resolved++;
        if (!b.caught) this.floatingText({ x: this.player.center.x, y: this.player.center.y - 26 }, t("web.geometry_missed"), GREY);
        this.updateCounters();
      }
    }
    this.beams = this.beams.filter((b) => {
      if (b.state === "warning" || b.t < BEAM_TIME) return true;
      b.light.destroy();
      return false;
    });
    this.drawPending();
    if (this.resolved === LINES && !this.beams.length) this.finish();
  }

  tryCatch(b) {
    if (b.caught || b.done) return;
    const c = this.player.center;
    const p = this.toPlane(c);
    if (lineDistance(b.m, b.q, p.x, p.y) * UNIT > BEAM_HALF + 4) return;
    b.caught = true;
    b.light.catch();
    this.catchRing(c);
    this.caught++;
    this.updateCounters();
    this.coinSound.play();
    this.popFx.setParticleTint(ORO);
    this.popFx.explode(16, c.x, c.y);
    this.floatingText({ x: c.x, y: c.y - 26 }, "+1", ORO, "gold16");
  }

  /** fascio preso: due anelli d'oro ai piedi del player e un lampo sul personaggio */
  catchRing(c) {
    for (const delay of [0, 110]) {
      const ring = this.add.ellipse(c.x, c.y + 6, 20, 11).setStrokeStyle(2, ORO).setDepth(c.y - 1).setAlpha(0);
      this.tweens.add({
        targets: ring, scale: { from: 0.6, to: 3.2 }, alpha: { from: 1, to: 0 }, delay, duration: 420, ease: "Quad.Out",
        onComplete: () => ring.destroy(),
      });
    }
    this.player.sprite.setTintFill(0xfff2b0);
    this.time.delayedCall(90, () => this.player.sprite.clearTint());
  }

  /** il fascio, e sopra come si legge la retta: il punto (0, q) e lo scalino 1 -> m */
  drawBeam(g, b, dt) {
    b.light.update(b.t, dt);
    const alpha = Math.min(1, b.t / 0.15, (BEAM_TIME - b.t) / 0.3);
    drawSlope(g, this.toWorld(0, b.q), this.toWorld(1, b.q), this.toWorld(1, b.q + b.m), Math.max(0, alpha));
  }

  /** in alto al centro: le rette risolte in attesa del fascio, col tempo che resta */
  drawPending() {
    const g = this.hudBox.clear();
    g.fillStyle(0x000000, 0.45).fillRoundedRect(W / 2 - 30, 3, 60, 22, 5);
    let y = 30;
    for (const b of this.beams) {
      if (b.state !== "warning") continue;
      const w = Math.max(90, b.label.textW + 20);
      const h = b.label.textH + 14;
      const left = 1 - b.t / WARNING;
      g.fillStyle(0x000000, 0.65).fillRoundedRect(W / 2 - w / 2, y, w, h, 5)
        .fillStyle(left < 0.3 ? 0xff5a4a : ORO, 1).fillRect(W / 2 - w / 2 + 5, y + h - 6, (w - 10) * left, 3);
      b.label.setPosition(W / 2, Math.round(y + 4 + b.label.textH / 2));
      y += h + 4;
    }
  }

  /** frecce sul bordo dello schermo verso le equazioni fuori dall'inquadratura */
  drawArrows() {
    const g = this.arrows.clear();
    const cam = this.cameras.main;
    for (const e of this.enemies) {
      if (e.solved) continue;
      const x = e.x - cam.scrollX;
      const y = e.y - cam.scrollY;
      if (x > 0 && x < W && y > 0 && y < H) continue;
      const a = Math.atan2(y - H / 2, x - W / 2);
      const k = Math.min((W / 2 - 12) / Math.abs(Math.cos(a)), (H / 2 - 12) / Math.abs(Math.sin(a)));
      const at = (r, da) => [W / 2 + Math.cos(a) * k + Math.cos(a + da) * r, H / 2 + Math.sin(a) * k + Math.sin(a + da) * r];
      g.fillStyle(0x191919, 0.8).fillTriangle(...at(11, 0), ...at(9, 2.6), ...at(9, -2.6));
      g.fillStyle(0xffffff, 0.9).fillTriangle(...at(8, 0), ...at(7, 2.6), ...at(7, -2.6));
    }
  }

  updateCounters() {
    this.caughtText.setText(`${t("web.geometry_beams")}: ${this.caught}/${LINES}`);
    this.leftText.setText(`${t("web.geometry_left")}: ${LINES - this.solvedCount}`);
  }

  // --- fine ---

  finish() {
    if (this.gameState !== "play") return;
    this.gameState = "over";
    this.beamGfx.clear();
    this.arrows.clear();
    this.aimDots.clear();
    const time = Math.round(this.elapsed * 10) / 10;
    const { isRecord, best } = addGeometryResult(this.caught, time);
    const D = DEPTH.overlay;
    const fixed = (o) => o.setScrollFactor(0).setDepth(D + 1);
    this.add.rectangle(0, 0, W, H, 0x000000, 0.5).setOrigin(0).setScrollFactor(0).setDepth(D);
    this.add.rectangle(W / 2, H / 2, 280, 170, 0x1e1e37, 0.95).setStrokeStyle(2, 0xd2d2e6).setScrollFactor(0).setDepth(D);
    const row = (dy, font, s, color) => fixed(shadowText(this, W / 2, H / 2 + dy, font, s, color).setOrigin(0.5));
    row(-60, "gold24", t("web.geometry"));
    row(-24, "gold16", `${t("web.geometry_beams")}: ${this.caught}/${LINES}`, ORO);
    row(0, "gold16", `${t("web.geometry_time")}: ${showTime(time)}`);
    row(26, "gold12", isRecord ? t("web.geometry_record")
      : `${t("web.geometry_best")}: ${best.beams}/${LINES}  ${showTime(best.time)}`, isRecord ? ORO : GREY);
    this.time.delayedCall(END_PAUSE, () => {
      row(60, "gold12", t(this.controls.isTouch ? "web.restart_touch" : "web.geometry_again"));
      this.gameState = "lost";   // da qui R o un click ricominciano (input.js)
    });
  }

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.hud.update(dt, this.input.activePointer);
    if (this.gameState !== "play") return;
    this.elapsed += dt;
    this.timeText.setText(formatDuration(this.elapsed));
    const c = this.player.center;
    this.player.update(dt, this.controls.getMove(), this.controls.getAim(c), this.playerObstacles);
    this.controls.update(false);
    this.updateCharge(dt);
    for (const e of this.enemies) this.moveEnemy(e, dt);
    this.updateBullets(dt);
    for (const e of this.enemies) e.update(dt);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.drawAimDots();
    this.drawArrows();
    this.updateBeams(dt);
  }
}

/** "1:07.3": a parita' di fasci contano i decimi */
function showTime(s) {
  return `${formatDuration(s)}.${Math.round(s * 10) % 10}`;
}
