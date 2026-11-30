import { DEPTH } from "../../config/settings.js";
import MathText from "../../ui/mathText.js";
import { EqXY, findConfronto, findSubstitution, isSystemSolved } from "../../math/systemXY.js";

// colori: inchiostro normale, confronto, sostituzione, risolto (verde di MathEnemy)
const INK = 0x000000;
const CONFRONTO_COLOR = 0x1f4fbf;
const SUBST_COLOR = 0xb34700;
const SOLVED_COLOR = 0x2e6b1f;

const ROW_GAP = 7;     // px tra le due righe
const BRACE_W = 6;     // larghezza della graffa
const BRACE_PAD = 4;   // aria tra graffa e formule
const EQ_SPACE = 3;    // aria ai lati dell'uguale (come OP_SPACE di MathText)
const SOLVE_DELAY = 2; // s tra la soluzione e la sparizione

// tempi della sostituzione numerica (ms)
const S_HIGHLIGHT = 1000; // numero trovato e variabile da sostituire evidenziati
const S_FLY = 900;        // il numero vola nell'altra riga
const S_STEP = 1300;      // ogni passo: parentesi, prodotto svolto, forma finale
// tempi del confronto (ms)
const C_HIGHLIGHT = 1200; // membri uguali evidenziati e collegati
const C_FADE = 500;       // i membri uguali svaniscono
const C_MOVE = 900;       // gli altri membri si avvicinano e formano la nuova equazione
const C_HOLD = 1100;      // la nuova equazione resta evidenziata

const tokensOf = (tokens) => ({ toTokens: () => tokens });
const otherSide = (side) => (side === "lhs" ? "rhs" : "lhs");

/** Una riga del sistema vista da BaseLevelScene (updateBullets, applyContactDamage):
 *  ha la sua hitbox e passa i colpi al sistema. Durante le animazioni e a sistema risolto
 *  conta come "risolta": i proiettili la attraversano senza effetto. */
class SystemRow {
  constructor(system, index) {
    this.system = system;
    this.index = index;
    this.hitbox = new Phaser.Geom.Rectangle();
    this.startExpr = null; // niente colpi minimi: la precisione qui non si calcola
    this.dead = false;
  }

  get solved() {
    return this.system.phase === "anim" || this.system.phase === "solved";
  }

  get topRight() {
    return { x: this.hitbox.right + 2, y: this.hitbox.top - 2 };
  }

  takeValue(value, op) {
    this.system.hit(this.index, value, op);
  }
}

/** Nemico-sistema: due equazioni in x e y (src/math/systemXY.js) unite da una graffa.
 *  Ogni riga si colpisce da sola; dopo ogni colpo, sulla riga colpita:
 *   - confronto (il primo passaggio, una volta sola): un membro uguale nell'altra riga ->
 *     i membri uguali si evidenziano e si collegano, svaniscono, e gli altri due membri si
 *     avvicinano a formare la nuova equazione; sotto riappare la riga originale piu' semplice;
 *   - sostituzione numerica: la riga e' v = numero e l'altra contiene v -> il numero (e la
 *     variabile da sostituire) si evidenziano, il numero vola nell'altra riga ed entra tra
 *     parentesi, si svolge il prodotto (ancora evidenziato) e la riga torna nera semplificata;
 *   - risolto quando una riga e' x = numero e l'altra y = numero.
 *  Le due righe (SystemRow) vanno in scene.enemies; il sistema chiama scene.onEnemySolved(this). */
export default class SystemEnemy {
  constructor(scene, x, y, rows) {
    this.scene = scene;
    this.x = x;
    this.y = y;
    this.rows = [...rows];
    this.phase = "elimina"; // "elimina" | "risolvi" | "anim" | "solved"
    this.dead = false;
    this.solveTimer = null;
    this.braceColor = INK;
    this.alpha = 1;

    this.facades = [new SystemRow(this, 0), new SystemRow(this, 1)];
    this.shadow = scene.add.ellipse(x, y, 20, 5, 0x000000, 0.1).setDepth(DEPTH.shadow);
    this.brace = scene.add.graphics();
    this.views = [this.makeView(), this.makeView()];
    this.showRow(0);
    this.showRow(1);
    this.layout();
  }

  // --- disegno ---

  makeView() {
    const mk = () => new MathText(this.scene, this.x, this.y);
    return { lhs: mk(), eq: mk(), rhs: mk() };
  }

  texts(i) {
    const v = this.views[i];
    return [v.lhs, v.eq, v.rhs];
  }

  allTexts() {
    return [...this.texts(0), ...this.texts(1)];
  }

  /** riga i dalla sua equazione, o dai token di un passo intermedio (hl -> colore sostituzione) */
  showRow(i, lhsTokens = null, rhsTokens = null) {
    const v = this.views[i];
    const r = this.rows[i];
    const opts = { keepAxis: true, highlight: SUBST_COLOR };
    v.lhs.setValue(lhsTokens ? tokensOf(lhsTokens) : r.lhs, opts);
    v.eq.setValue(tokensOf([{ t: "text", s: "=" }]), opts);
    v.rhs.setValue(rhsTokens ? tokensOf(rhsTokens) : r.rhs, opts);
  }

  setRowColor(i, color) {
    for (const t of this.texts(i)) t.setColor(color);
  }

  /** righe allineate a sinistra dopo la graffa, il tutto centrato in (x, y); hitbox per riga */
  layout() {
    const boxes = this.views.map((v) => {
      const parts = [v.lhs, v.eq, v.rhs];
      return {
        w: v.lhs.textW + v.eq.textW + v.rhs.textW + EQ_SPACE * 2,
        top: Math.min(...parts.map((p) => p.textTop)),
        bottom: Math.max(...parts.map((p) => p.textBottom)),
      };
    });
    const h0 = boxes[0].bottom - boxes[0].top;
    const h1 = boxes[1].bottom - boxes[1].top;
    const totalH = h0 + ROW_GAP + h1;
    const totalW = BRACE_W + BRACE_PAD + Math.max(boxes[0].w, boxes[1].w);
    const left = Math.round(this.x - totalW / 2);
    const textLeft = left + BRACE_W + BRACE_PAD;
    const top = Math.round(this.y - totalH / 2);
    const axes = [top - boxes[0].top, top + h0 + ROW_GAP - boxes[1].top];

    this.views.forEach((v, i) => {
      const b = boxes[i];
      let x = textLeft;
      for (const [p, gap] of [[v.lhs, EQ_SPACE], [v.eq, EQ_SPACE], [v.rhs, 0]]) {
        p.setPosition(Math.round(x + p.textW / 2), axes[i]).setDepth(this.y);
        x += p.textW + gap;
      }
      this.facades[i].hitbox.setTo(textLeft - 2, axes[i] + b.top - 2, b.w + 4, b.bottom - b.top + 4);
    });

    this.braceBox = { x: left, top: top - 2, bottom: top + totalH + 2 };
    this.drawBrace();
    this.shadow.setPosition(this.x, top + totalH + 6).setSize(totalW + 4, 5);
  }

  /** graffa "{" a pixel: aste di 2 px, punta a sinistra a meta' altezza */
  drawBrace() {
    const { x, top, bottom } = this.braceBox;
    const mid = Math.round((top + bottom) / 2);
    this.brace.clear().setDepth(this.y).setAlpha(this.alpha).fillStyle(this.braceColor, 1)
      .fillRect(x + 4, top, 2, 1)
      .fillRect(x + 2, top + 1, 2, mid - top - 2)
      .fillRect(x, mid - 1, 2, 2)
      .fillRect(x + 2, mid + 1, 2, bottom - mid - 2)
      .fillRect(x + 4, bottom - 1, 2, 1);
  }

  pulse(targets, from = 1.35, duration = 160) {
    this.scene.tweens.add({ targets, scale: { from, to: 1 }, duration });
  }

  /** "battito" ripetuto: per attirare l'occhio su un pezzo evidenziato */
  throb(targets, times = 2) {
    this.scene.tweens.add({ targets, scale: { from: 1, to: 1.25 }, duration: 200, yoyo: true, repeat: times - 1 });
  }

  // --- colpi e regole ---

  hit(i, value, op) {
    if (this.phase === "anim" || this.phase === "solved") return;
    this.rows[i] = this.rows[i].apply(op, value);
    this.showRow(i);
    this.layout();
    this.pulse(this.texts(i));
    this.afterChange(i);
  }

  /** regole sulla riga i appena cambiata (da un colpo o dalla fine di un'animazione) */
  afterChange(i) {
    const R = this.rows[i];
    const S = this.rows[1 - i];
    if (this.phase === "elimina") {
      const c = findConfronto(R, S);
      if (c) { this.playConfronto(i, c); return; }
    }
    const sub = findSubstitution(R, S);
    if (sub) { this.playSubstitution(i, sub); return; }
    if (isSystemSolved(this.rows[0], this.rows[1])) this.win();
  }

  /** chiama fn dopo ms, se nel frattempo il sistema non e' sparito */
  later(ms, fn) {
    this.scene.time.delayedCall(ms, () => { if (!this.dead) fn(); });
  }

  /** confronto: i membri uguali si evidenziano e si collegano, poi svaniscono; gli altri due
   *  membri si avvicinano e formano la nuova equazione; sotto riappare la riga tenuta */
  playConfronto(i, c) {
    this.phase = "anim";
    const scene = this.scene;
    const j = 1 - i;
    const mR = this.views[i][c.sideR];
    const mS = this.views[j][c.sideS];
    const oR = this.views[i][otherSide(c.sideR)];
    const oS = this.views[j][otherSide(c.sideS)];
    mR.setColor(CONFRONTO_COLOR);
    mS.setColor(CONFRONTO_COLOR);

    // 1) linea tratteggiata tra i due membri uguali, che battono
    const [upper, lower] = mR.y < mS.y ? [mR, mS] : [mS, mR];
    const link = scene.add.graphics().setDepth(DEPTH.worldFx).fillStyle(CONFRONTO_COLOR, 1);
    const x0 = upper.x;
    const y0 = upper.y + upper.textBottom + 1;
    const x1 = lower.x;
    const y1 = lower.y + lower.textTop - 1;
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 2));
    for (let k = 0; k <= n; k += 2) link.fillRect(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n), 1, 1);
    this.throb([mR, mS], 3);

    // 2) i membri uguali svaniscono (e l'uguale della riga S); gli altri due diventano blu
    scene.time.delayedCall(C_HIGHLIGHT, () => {
      link.destroy();
      if (this.dead) return;
      scene.tweens.add({ targets: [mR, mS, this.views[j].eq], alpha: 0, scale: 0.6, duration: C_FADE });
      oR.setColor(CONFRONTO_COLOR);
      oS.setColor(CONFRONTO_COLOR);
      this.views[i].eq.setColor(CONFRONTO_COLOR);
    });

    // 3) nuove righe (ancora invisibili) per sapere dove andare; gli altri membri e l'uguale
    //    di R scivolano nelle posizioni della nuova equazione. Il membro piu' a sinistra (a pari
    //    posizione quello della riga in alto) va a sinistra: i pezzi non si incrociano
    const flip = oR.x > oS.x + 1 || (Math.abs(oR.x - oS.x) <= 1 && i > j);
    const result = flip ? new EqXY(c.result.rhs, c.result.lhs) : c.result;
    let old = null;
    this.later(C_HIGHLIGHT + C_FADE, () => {
      old = this.views;
      const kept = c.keep === "R" ? this.rows[i] : this.rows[j];
      this.rows = [result, kept];
      this.views = [this.makeView(), this.makeView()];
      this.showRow(0);
      this.showRow(1);
      this.layout();
      for (const t of this.allTexts()) t.setAlpha(0);
      const eqR = old[i].eq;
      const [toR, toS] = flip ? [this.views[0].rhs, this.views[0].lhs] : [this.views[0].lhs, this.views[0].rhs];
      const moves = [[oR, toR], [eqR, this.views[0].eq], [oS, toS]];
      for (const [from, to] of moves) {
        scene.tweens.add({ targets: from, x: to.x, y: to.y, duration: C_MOVE, ease: "Quad.InOut" });
      }
    });

    // 4) la nuova equazione prende il posto dei pezzi, blu; la riga tenuta riappare sotto
    this.later(C_HIGHLIGHT + C_FADE + C_MOVE, () => {
      for (const v of old) for (const t of [v.lhs, v.eq, v.rhs]) { scene.tweens.killTweensOf(t); t.destroy(); }
      for (const t of this.texts(0)) t.setAlpha(1);
      this.setRowColor(0, CONFRONTO_COLOR);
      this.pulse(this.texts(0), 1.3, 220);
      for (const t of this.texts(1)) scene.tweens.add({ targets: t, alpha: { from: 0, to: 1 }, duration: 500 });
    });

    // 5) torna nera: si lavora sulla nuova equazione
    this.later(C_HIGHLIGHT + C_FADE + C_MOVE + C_HOLD, () => {
      this.setRowColor(0, INK);
      this.phase = "risolvi";
      this.afterChange(0);
    });
  }

  /** sostituzione numerica: numero trovato e variabile da sostituire evidenziati; il numero vola
   *  nell'altra riga ed entra tra parentesi; si svolge il prodotto; la riga torna nera semplificata */
  playSubstitution(i, sub) {
    this.phase = "anim";
    const scene = this.scene;
    const j = 1 - i;
    const src = this.views[i][otherSide(sub.side)];
    const steps = this.rows[j].substitutionSteps(sub.v, sub.expr);

    // 1) evidenzia il numero trovato e, nell'altra riga, la variabile che verra' sostituita
    src.setColor(SUBST_COLOR);
    const vh = this.rows[j].varHighlight(sub.v);
    this.showRow(j, vh.lhs, vh.rhs);
    this.layout();
    const dest = this.views[j][this.rows[j].lhs.has(sub.v) ? "lhs" : "rhs"];
    this.throb([src, dest], 2);

    // 2) una copia del numero vola sul membro con la variabile
    this.later(S_HIGHLIGHT, () => {
      const fly = new MathText(scene, src.x, src.y, { color: SUBST_COLOR })
        .setValue(sub.expr, { keepAxis: true }).setDepth(DEPTH.worldFx);
      scene.tweens.add({
        targets: fly, x: dest.x, y: dest.y, duration: S_FLY, ease: "Quad.InOut",
        onComplete: () => fly.destroy(),
      });
      scene.tweens.add({ targets: dest, alpha: 0.35, duration: S_FLY * 0.8, delay: S_FLY * 0.2 });
    });

    // 3) i passi: parentesi (evidenziata), prodotto svolto (evidenziato), forma finale (nera)
    const start = S_HIGHLIGHT + S_FLY;
    steps.forEach((step, k) => this.later(start + S_STEP * k, () => {
      this.showStep(j, step);
      if (k === steps.length - 1) this.setRowColor(i, INK); // forma finale: tutto torna nero
    }));

    // 4) fine: la riga di arrivo e' semplificata
    this.later(start + S_STEP * steps.length, () => {
      this.rows[j] = this.rows[j].substitute(sub.v, sub.expr);
      this.showRow(j);
      this.setRowColor(i, INK);
      this.layout();
      this.phase = "risolvi";
      this.afterChange(j);
    });
  }

  showStep(j, step) {
    for (const t of this.texts(j)) { this.scene.tweens.killTweensOf(t); t.setAlpha(1); }
    this.showRow(j, step.lhs, step.rhs);
    this.layout();
    this.pulse(this.texts(j), 1.2, 200);
  }

  win() {
    this.phase = "solved";
    this.solveTimer = SOLVE_DELAY;
    for (const t of this.allTexts()) t.setColor(SOLVED_COLOR);
    this.braceColor = SOLVED_COLOR;
    this.drawBrace();
    this.pulse(this.allTexts(), 1.2);
  }

  update(dt) {
    if (this.solveTimer === null || this.dead) return;
    this.solveTimer -= dt;
    this.alpha = Math.max(0.2, this.solveTimer / SOLVE_DELAY);
    for (const t of this.allTexts()) t.setAlpha(this.alpha);
    this.drawBrace();
    if (this.solveTimer <= 0) {
      this.dead = true;
      for (const f of this.facades) f.dead = true;
      this.scene.onEnemySolved(this);
      this.destroy();
    }
  }

  destroy() {
    this.dead = true;
    for (const f of this.facades) f.dead = true;
    for (const t of this.allTexts()) { this.scene.tweens.killTweensOf(t); t.destroy(); }
    this.brace.destroy();
    this.shadow.destroy();
  }
}
