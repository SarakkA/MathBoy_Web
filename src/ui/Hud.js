import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H, BLU, ROSSO, VIOLA, ORO, DEPTH } from "../config/settings.js";
import { shadedBall, shadowText } from "../core/utils.js";
import { t } from "../core/i18n.js";
import { valueLabel } from "./valueLabel.js";
import MathText from "./mathText.js";
import { powerTokens } from "../math/tokens.js";

const CHAPTER_FADE_IN = 0.8;
const CHAPTER_HOLD = 2.5;
const CHAPTER_FADE_OUT = 1.0;
const BUTTON_UP = 4;   // offset dei bottoni +/- da rilasciati (level_base.py button_offset)
const CHARGE_RADIUS = 14; // charge_circle.py, attorno ai bottoni +/-
// bottone pausa / torna al menu in alto a destra (timer e ping finiscono a W - 50)
const MENU_BTN = { x: W - 32, y: 6, w: 24, h: 20 };
const MENU_HIT = 8;       // margine in piu' dell'area di tocco

/** HUD a schermo fisso (hud.py + cuori + titolo del capitolo + contatore FPS + cursore).
 *  Legge tutto dalla run, cosi' resta allineato quando un baule sblocca qualcosa. */
export default class Hud {
  /** coins: false nasconde le monete (multiplayer); le vite si nascondono con run.lives = 0 */
  constructor(scene, run, { titleKey = null, playerName = "", coins = true } = {}) {
    this.scene = scene;
    this.run = run;
    const fixed = (o) => o.setScrollFactor(0).setDepth(DEPTH.hud);
    this.fixed = fixed;

    // nome del giocatore (hud.py: topleft 12, 12)
    if (playerName) shadowText(scene, 12, 12, "gold12", playerName).setScrollFactor(0).setDepth(DEPTH.hud);

    // cuori in alto a sinistra (level_Z.py: pos = (10 + i*20, 25))
    this.hearts = [];
    this.setHearts(run.lives);

    // monete
    fixed(scene.add.image(11, 50, "coin", 0).setOrigin(0, 0.5)).setVisible(coins);
    this.score = shadowText(scene, 28, 50, "gold12", ": 0").setOrigin(0, 0.5).setScrollFactor(0).setDepth(DEPTH.hud);
    if (!coins) this.score.setAlpha(0);

    // selettore valori (colonna a destra), ricostruito se cambiano i valori
    this.selector = [];
    this.selectorValues = "";

    // bottoni + e - in basso a destra: visibili solo se sbloccati, si abbassano col tasto premuto.
    // In modalita' touch diventano piu' grandi e distanziati, da premere col pollice.
    this.buttonOffset = [BUTTON_UP, BUTTON_UP];
    this.touchMode = false;
    this.buttons = [
      { desk: { x: W - 84, y: H - 44 }, touch: { x: W - 112, y: H - 46 }, color: BLU, key: "ball_btn_add", sym: "+", full: "×" },
      { desk: { x: W - 44, y: H - 44 }, touch: { x: W - 50, y: H - 46 }, color: ROSSO, key: "ball_btn_sub", sym: "-", full: "÷" },
    ].map((b) => ({
      ...b,
      x: b.desk.x,
      baseY: b.desk.y,
      bg: fixed(scene.add.circle(b.desk.x, b.desk.y, 12, 0x282828, 0.55)),
      ball: fixed(scene.add.image(b.desk.x, b.desk.y, shadedBall(scene, b.key, 12, b.color))),
      label: fixed(scene.add.bitmapText(b.desk.x + 1, b.desk.y - 2, "gold32", b.sym).setOrigin(0.5)),
    }));

    // carica di × e ÷: arco che si riempie, poi anello che pulsa (charge_circle.py)
    this.charge = [0, 0];
    this.power = [0, 0];       // seconda carica: potenza e radice (solo con run.canPow / canRoot)
    this.pulse = 0;
    this.chargeGfx = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH.hud + 1);

    // FPS + renderer: serve a misurare il lag (nascosto, F3 per mostrarlo)
    this.renderer = scene.game.renderer.type === Phaser.WEBGL ? "WebGL" : "Canvas";
    this.fps = fixed(scene.add.bitmapText(4, H - 4, "gold12", "").setOrigin(0, 1));
    this.fps.setVisible(scene.registry.get("showFps") === true);
    this.fpsTimer = 0;

    // titolo del capitolo in alto al centro (solo entrando nel mondo)
    this.chapter = null;
    if (titleKey) {
      this.chapter = shadowText(scene, W / 2, 26, "gold24", t(titleKey))
        .setOrigin(0.5, 0).setScrollFactor(0).setDepth(DEPTH.hud).setAlpha(0);
    }
    this.chapterTimer = 0;

    // bottone pausa: apre "Tornare al menu?" (scenes/PauseScene.js)
    this.menuRect = new Phaser.Geom.Rectangle(MENU_BTN.x, MENU_BTN.y, MENU_BTN.w, MENU_BTN.h);
    this.menuHit = Phaser.Geom.Rectangle.Inflate(Phaser.Geom.Rectangle.Clone(this.menuRect), MENU_HIT, MENU_HIT);
    this.menuGfx = fixed(scene.add.graphics());
    this.menuHover = null;
    this.drawMenuButton(false);

    // cursore: 4 tacche di mirino (ui/cursor.py)
    this.cursor = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH.cursor);
    this.clickT = 0;
  }

  /** riquadro scuro con il simbolo della pausa (due barrette) */
  drawMenuButton(hover) {
    if (hover === this.menuHover) return;
    this.menuHover = hover;
    const r = this.menuRect;
    const cx = Math.round(r.centerX);
    const cy = Math.round(r.centerY);
    this.menuGfx.clear()
      .fillStyle(hover ? 0xc8c832 : 0x282828, hover ? 0.9 : 0.55).fillRoundedRect(r.x, r.y, r.width, r.height, 4)
      .lineStyle(1, 0xffffff, 0.6).strokeRoundedRect(r.x + 0.5, r.y + 0.5, r.width - 1, r.height - 1, 4)
      .fillStyle(0xffffff, 0.9).fillRect(cx - 5, cy - 5, 3, 10).fillRect(cx + 2, cy - 5, 3, 10);
  }

  /** il punto (coordinate dello schermo) cade sul bottone pausa? */
  menuButtonHit(x, y) {
    return Phaser.Geom.Rectangle.Contains(this.menuHit, x, y);
  }

  /** bottoni grandi per il pollice e niente cursore (input.js decide la modalita') */
  setTouchMode(on) {
    this.touchMode = on;
    const scale = on ? 22 / 12 : 1;
    for (const b of this.buttons) {
      const pos = on ? b.touch : b.desk;
      b.x = pos.x;
      b.baseY = pos.y;
      b.bg.setPosition(pos.x, pos.y).setScale(scale);
      b.ball.setX(pos.x).setScale(scale);
      b.label.setX(pos.x + 1).setScale(on ? 1.6 : 1);
    }
    if (on) this.cursor.clear();
  }

  /** centri dei bottoni +/- (per le aree di tocco) */
  buttonPositions() {
    return this.buttons.map((b) => ({ x: b.x, y: b.baseY }));
  }

  /** centri delle palline del selettore valori (per le aree di tocco) */
  selectorPositions() {
    return this.selector.map((s) => ({ x: s.ball.x, y: s.ball.y }));
  }

  /** i: 0 = bottone +/×, 1 = bottone -/÷; ratio da 0 a 1 (0 = non in carica);
   *  power: seconda carica, da × a potenza e da ÷ a radice */
  setCharge(i, ratio, power = 0) {
    this.charge[i] = ratio;
    this.power[i] = power;
  }

  /** seconda carica piena: sul bottone compare x² o ³√x, col numero selezionato */
  powerLabel(b, i, on) {
    if (!on) {
      b.powLabel?.setVisible(false);
      return;
    }
    const value = this.run.values[this.run.valueIndex];
    if (!b.powLabel) {
      b.powLabel = new MathText(this.scene, 0, 0, { color: 0xffffff, intFont: "gold16" })
        .setScrollFactor(0).setDepth(DEPTH.hud + 2);
    }
    if (b.powValue !== value) {
      b.powValue = value;
      b.powLabel.setValue({ toTokens: () => powerTokens(i === 0, value) });
    }
    b.powLabel.setVisible(true).setScale(this.touchMode ? 1.6 : 1)
      .setPosition(b.x, b.baseY - this.buttonOffset[i]);
  }

  notifyClick(button) {
    this.clickT = 0.12;
    if (button === 0) this.buttonOffset[0] = 0;
    if (button === 2) this.buttonOffset[1] = 0;
  }

  notifyRelease(button) {
    if (button === 0) this.buttonOffset[0] = BUTTON_UP;
    if (button === 2) this.buttonOffset[1] = BUTTON_UP;
  }

  toggleFps() {
    this.fps.setVisible(!this.fps.visible);
    this.scene.registry.set("showFps", this.fps.visible);
  }

  /** n cuori pieni (Potenze e radici li rimette a ogni ondata) */
  setHearts(n) {
    for (const heart of this.hearts) {
      this.scene.tweens.killTweensOf(heart);
      heart.destroy();
    }
    this.hearts = Array.from({ length: n },
      (_, i) => this.fixed(this.scene.add.image(10 + i * 20, 25, "heart").setOrigin(0)));
  }

  blinkHeart(index) {
    const heart = this.hearts[index];
    if (!heart) return;
    this.scene.tweens.add({
      targets: heart, alpha: 0, duration: 200, yoyo: true, repeat: 9,
      onComplete: () => heart.destroy(),
    });
  }

  buildSelector() {
    this.selector.forEach((s) => { s.ring.destroy(); s.ball.destroy(); s.label.destroy(); });
    const values = this.run.values;
    const ringColor = this.run.ringColor ?? VIOLA; // la modalita' Specchio lo cambia a ogni fase
    const startY = H / 2 - ((values.length - 1) * 30) / 2;
    this.selector = values.map((v, i) => {
      const cx = W - 30;
      const cy = startY + i * 30;
      return {
        ring: this.fixed(this.scene.add.circle(cx, cy, 12).setStrokeStyle(3, ringColor)),
        ball: this.fixed(this.scene.add.image(cx, cy, shadedBall(this.scene, "ball_sel", 11, 0xebebeb))),
        // le frazioni (modalita' Specchio) impilate, gli interi troppo larghi rimpiccioliti
        label: this.fixed(valueLabel(this.scene, cx, cy, v, { maxW: 20 })),
      };
    });
    this.selectorValues = this.selectorKey();
  }

  /** valori e colore dell'anello: se cambia qualcosa il selettore si ricostruisce */
  selectorKey() {
    return `${this.run.values.join(",")}|${this.run.ringColor ?? ""}`;
  }

  update(dt, pointer) {
    const run = this.run;
    this.score.setText(`: ${run.score}`);

    if (this.selectorKey() !== this.selectorValues) this.buildSelector();
    this.selector.forEach((s, i) => {
      const selected = i === run.valueIndex;
      s.ring.setVisible(selected);
      s.ball.setScale(selected ? 1 : 0.75).setAlpha(selected ? 1 : 0.6);
      s.label.setTint(selected ? 0x000000 : 0x464646);
    });

    const allowed = [run.canAdd, run.canSub];
    const scale = this.touchMode ? 22 / 12 : 1;
    this.chargeGfx.clear();
    this.pulse += dt * 30;
    this.buttons.forEach((b, i) => {
      b.ball.setVisible(allowed[i]).setY(b.baseY - this.buttonOffset[i]);
      const full = this.charge[i] >= 1;
      // a carica piena + diventa × (font 24 come big_fontx di hud.py) e - diventa ÷
      b.label.setFont(full && b.full === "×" ? "gold24" : "gold32").setText(full ? b.full : b.sym)
        .setVisible(allowed[i] && this.power[i] < 1).setY(b.baseY - 2 - this.buttonOffset[i]);
      this.powerLabel(b, i, allowed[i] && this.power[i] >= 1);
      const ratio = this.charge[i];
      if (ratio <= 0 || !allowed[i]) return;
      const r = CHARGE_RADIUS * scale;
      if (!full) {
        const start = -Math.PI / 2;
        this.chargeGfx.lineStyle(2, 0xffffff, 1).beginPath()
          .arc(b.x, b.baseY - 1, r, start, start + ratio * Math.PI * 2).strokePath();
      } else {
        const p = (Math.sin(this.pulse) + 1) / 2;
        const thick = Math.floor(p * 3) + 2;
        const power = this.power[i];
        this.chargeGfx.lineStyle(thick, power >= 1 ? ORO : 0xffffff, 1).strokeCircle(b.x, b.baseY, r - 1 + thick / 2);
        if (power > 0 && power < 1) {
          const start = -Math.PI / 2;
          this.chargeGfx.lineStyle(3, ORO, 1).beginPath()
            .arc(b.x, b.baseY, r + 5, start, start + power * Math.PI * 2).strokePath();
        }
      }
    });

    this.fpsTimer -= dt;
    if (this.fpsTimer <= 0) {
      this.fpsTimer = 0.25;
      this.fps.setText(`FPS ${Math.round(this.scene.game.loop.actualFps)}  ${this.renderer}`);
    }

    // titolo: dissolvenza con smoothstep (level_base.py chapter_title_alpha)
    if (this.chapter) {
      this.chapterTimer += dt;
      const ct = this.chapterTimer;
      let k;
      if (ct < CHAPTER_FADE_IN) k = ct / CHAPTER_FADE_IN;
      else if (ct < CHAPTER_FADE_IN + CHAPTER_HOLD) k = 1;
      else k = 1 - (ct - CHAPTER_FADE_IN - CHAPTER_HOLD) / CHAPTER_FADE_OUT;
      k = Phaser.Math.Clamp(k, 0, 1);
      this.chapter.setAlpha(k * k * (3 - 2 * k));
    }

    // cursore (solo con il mouse)
    if (this.clickT > 0) this.clickT = Math.max(0, this.clickT - dt);
    this.drawMenuButton(!this.touchMode && Phaser.Geom.Rectangle.Contains(this.menuRect, pointer.x, pointer.y));
    if (this.touchMode) return;
    const pop = this.clickT / 0.12;
    const g = 8 - 4 * Math.max(this.charge[0], this.charge[1]) + 4 * pop; // si stringe in carica
    const tick = 4;
    const px = Math.round(pointer.x);
    const py = Math.round(pointer.y);
    this.cursor.clear().lineStyle(1, 0xf0f0f0, 1);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      this.cursor.lineBetween(px + dx * g, py + dy * g, px + dx * (g + tick), py + dy * (g + tick));
    }
  }
}
