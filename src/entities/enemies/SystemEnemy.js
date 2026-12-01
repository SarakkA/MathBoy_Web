import { DEPTH } from "../../config/settings.js";
import { t } from "../../core/i18n.js";
import MathText from "../../ui/mathText.js";
import { EqXY, nextRule, applyRule, blockedConfronto, eqKey } from "../../math/systemXY.js";

// colori: inchiostro normale, confronto, sostituzione, risolto (verde di MathEnemy)
const INK = 0x000000;
const CONFRONTO_COLOR = 0x1f4fbf;
const SUBST_COLOR = 0xb34700;
const SOLVED_COLOR = 0x2e6b1f;
const HINT_COLOR = 0xc81e1e; // la variabile che impedisce il confronto

// impaginazione: ogni riga e' alta almeno quanto una riga con le frazioni (numeratore e
// denominatore in gold12 attorno all'asse), cosi' le righe non saltano quando una frazione
// compare o sparisce; tra una riga e l'altra c'e' aria per mirare
const ROW_HALF = 10;   // px sopra e sotto l'asse di ogni riga, come minimo
const ROW_GAP = 14;    // px tra le righe
const HIT_PAD_X = 3;   // margine della hitbox ai lati della formula
const HIT_PAD_Y = 6;   // e sopra/sotto (meno di ROW_GAP / 2: le hitbox non si toccano)
const BRACE_W = 6;     // larghezza della graffa
const BRACE_PAD = 5;   // aria tra graffa e formule
const EQ_SPACE = 4;    // aria ai lati dell'uguale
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
// avviso "confronto bloccato" (ms)
const HINT_DELAY = 1000;  // parte solo se per un secondo non si colpisce niente (raffiche: niente avvisi)
const HINT_MS = 1400;     // membri uguali in blu e variabile colpevole in rosso
const HINT_TEXT_MS = 1900;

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

/** Nemico-sistema: 2 o 3 equazioni in x, y (, z) (src/math/systemXY.js) unite da una graffa.
 *  Ogni riga si colpisce da sola; dopo ogni colpo partono da sole le regole (nextRule):
 *   - confronto: un membro uguale in un'altra riga -> i membri uguali si evidenziano e si
 *     collegano, svaniscono, e gli altri due membri si avvicinano a formare la nuova equazione
 *     (al posto piu' in alto delle due righe); nell'altro posto riappare la riga originale piu'
 *     semplice. Nel 3x3 succede due volte (3 -> 2 variabili) e poi una terza (2 -> 1);
 *   - sostituzione numerica: una riga e' v = numero e un'altra contiene v -> il numero (e la
 *     variabile da sostituire) si evidenziano, il numero vola nell'altra riga ed entra tra
 *     parentesi, si svolge il prodotto (ancora evidenziato) e la riga torna nera semplificata;
 *   - risolto quando ogni riga e' "variabile = numero".
 *  Le righe (SystemRow) vanno in scene.enemies; il sistema chiama scene.onEnemySolved(this). */
export default class SystemEnemy {
  constructor(scene, x, y, rows) {
    this.scene = scene;
    this.x = x;
    this.y = y;
    this.rows = [...rows];
    this.phase = "play"; // "play" | "anim" | "solved"
    this.dead = false;
    this.solveTimer = null;
    this.hint = null; // righe con l'avviso "confronto bloccato" acceso
    this.chainSeen = new Set(); // equazioni della catena di regole in corso (vedi settle)
    this.braceColor = INK;
    this.alpha = 1;

    this.facades = this.rows.map((_, i) => new SystemRow(this, i));
    this.shadow = scene.add.ellipse(x, y, 20, 5, 0x000000, 0.1).setDepth(DEPTH.shadow);
    this.brace = scene.add.graphics();
    this.views = this.rows.map(() => this.makeView());
    this.rows.forEach((_, i) => this.showRow(i));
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
    return this.views.flatMap((_, i) => this.texts(i));
  }

  /** riga i dalla sua equazione, o dai token di un passo intermedio (hl -> colore sostituzione) */
  showRow(i, lhsTokens = null, rhsTokens = null, highlight = SUBST_COLOR) {
    const v = this.views[i];
    const r = this.rows[i];
    const opts = { keepAxis: true, highlight };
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
        top: Math.min(-ROW_HALF, ...parts.map((p) => p.textTop)),
        bottom: Math.max(ROW_HALF, ...parts.map((p) => p.textBottom)),
      };
    });
    const heights = boxes.map((b) => b.bottom - b.top);
    const totalH = heights.reduce((a, h) => a + h, 0) + ROW_GAP * (boxes.length - 1);
    const totalW = BRACE_W + BRACE_PAD + Math.max(...boxes.map((b) => b.w));
    const left = Math.round(this.x - totalW / 2);
    const textLeft = left + BRACE_W + BRACE_PAD;
    const top = Math.round(this.y - totalH / 2);

    let rowTop = top;
    this.views.forEach((v, i) => {
      const b = boxes[i];
      const axis = rowTop - b.top;
      let x = textLeft;
      for (const [p, gap] of [[v.lhs, EQ_SPACE], [v.eq, EQ_SPACE], [v.rhs, 0]]) {
        p.setPosition(Math.round(x + p.textW / 2), axis).setDepth(this.y);
        x += p.textW + gap;
      }
      this.facades[i].hitbox.setTo(
        textLeft - HIT_PAD_X, rowTop - HIT_PAD_Y,
        b.w + HIT_PAD_X * 2, heights[i] + HIT_PAD_Y * 2,
      );
      rowTop += heights[i] + ROW_GAP;
    });

    this.braceBox = { x: left, top: top - 2, bottom: top + totalH + 2 };
    this.drawBrace();
    this.shadow.setPosition(this.x, top + totalH + 8).setSize(totalW + 4, 5);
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
    if (this.phase !== "play") return;
    this.clearHint();
    this.rows[i] = this.rows[i].apply(op, value);
    this.showRow(i);
    this.layout();
    this.pulse(this.texts(i));
    // catena di regole automatiche di questo colpo: equazioni da non ricreare (runRules)
    this.chainSeen = new Set(this.rows.map(eqKey));
    this.settle([i], false);
    if (this.phase !== "play") return;
    // avviso "confronto bloccato" dopo un secondo, se intanto non e' cambiato niente
    const snap = [...this.rows];
    this.later(HINT_DELAY, () => {
      if (this.phase !== "play" || this.hint || !this.rows.every((r, k) => r === snap[k])) return;
      const seen = new Set(this.rows.map(eqKey));
      for (let j = 0; j < this.rows.length; j++) {
        const b = j !== i && blockedConfronto(this.rows[i], this.rows[j], seen);
        if (b) { this.hintBlocked(i, j, b); break; }
      }
    });
  }

  /** membri uguali ma niente confronto: i membri uguali diventano blu e, negli altri membri, la
   *  variabile che non sparirebbe lampeggia in rosso, con una scritta. Non blocca il gioco */
  hintBlocked(i, j, b) {
    const scene = this.scene;
    const R = this.rows[i];
    const S = this.rows[j];
    this.hint = [i, j];
    for (const [k, side] of [[i, b.sideR], [j, b.sideS]]) {
      const hl = this.rows[k].termsHighlight(b.vars, otherSide(side));
      this.showRow(k, hl.lhs, hl.rhs, HINT_COLOR);
    }
    this.layout();
    const same = [this.views[i][b.sideR], this.views[j][b.sideS]];
    for (const m of same) m.setColor(CONFRONTO_COLOR);
    this.throb(same, 2);
    const culprits = [this.views[i][otherSide(b.sideR)], this.views[j][otherSide(b.sideS)]];
    scene.tweens.add({ targets: culprits, alpha: 0.35, duration: 180, yoyo: true, repeat: 3 });

    const v = b.vars.join(", ");
    const y = this.braceBox.top - 12;
    const shadow = scene.add.bitmapText(this.x + 1, y + 1, "gold12", t("web.confronto_blocked", { v }))
      .setOrigin(0.5).setTint(0x191919).setDepth(DEPTH.worldFx);
    const main = scene.add.bitmapText(this.x, y, "gold12", t("web.confronto_blocked", { v }))
      .setOrigin(0.5).setTint(0xff6a5a).setDepth(DEPTH.worldFx + 0.01);
    scene.tweens.add({
      targets: [main, shadow], y: "-=10", alpha: { from: 1, to: 0 }, delay: HINT_TEXT_MS - 500, duration: 500,
      onComplete: () => { main.destroy(); shadow.destroy(); },
    });

    // torna tutto normale, se nel frattempo le due righe non sono cambiate
    this.later(HINT_MS, () => {
      if (this.rows[i] === R && this.rows[j] === S && this.phase === "play") this.clearHint();
    });
  }

  /** toglie i colori dell'avviso (anche se il giocatore colpisce mentre e' acceso) */
  clearHint() {
    if (!this.hint) return;
    for (const k of this.hint) {
      for (const tx of this.texts(k)) { this.scene.tweens.killTweensOf(tx); tx.setAlpha(1).setScale(1); }
      this.setRowColor(k, INK);
      this.showRow(k);
    }
    this.hint = null;
    this.layout();
  }

  /** applica la prossima regola (confronto, sostituzione) o la vittoria, come runRules in
   *  src/math/systemXY.js ma animato: changed sono le righe appena cambiate; strict per i
   *  confronti automatici a catena (solo se calano le variabili) */
  settle(changed, strict) {
    const rule = nextRule(this.rows, changed, this.chainSeen, strict);
    if (!rule) { this.phase = "play"; return; }
    if (rule.type === "solved") this.win();
    else if (rule.type === "confronto") this.playConfronto(rule);
    else this.playSubstitution(rule);
  }

  /** chiama fn dopo ms, se nel frattempo il sistema non e' sparito */
  later(ms, fn) {
    this.scene.time.delayedCall(ms, () => { if (!this.dead) fn(); });
  }

  /** confronto: i membri uguali si evidenziano e si collegano, poi svaniscono; gli altri due
   *  membri si avvicinano e formano la nuova equazione; nell'altro posto riappare la riga tenuta */
  playConfronto(rule) {
    const { i, j, c } = rule;
    this.phase = "anim";
    const scene = this.scene;
    const lo = Math.min(i, j);
    const hi = Math.max(i, j);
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
    //    posizione quello della riga in alto) va a sinistra: i pezzi non si incrociano.
    //    Le righe non coinvolte restano come sono
    const flip = oR.x > oS.x + 1 || (Math.abs(oR.x - oS.x) <= 1 && i > j);
    const result = flip ? new EqXY(c.result.rhs, c.result.lhs) : c.result;
    let old = null;
    this.later(C_HIGHLIGHT + C_FADE, () => {
      old = [this.views[i], this.views[j]];
      this.rows = applyRule(this.rows, rule, result);
      this.views[lo] = this.makeView();
      this.views[hi] = this.makeView();
      this.showRow(lo);
      this.showRow(hi);
      this.layout();
      for (const t of [...this.texts(lo), ...this.texts(hi)]) t.setAlpha(0);
      const eqR = old[0].eq;
      const target = this.views[lo];
      const [toR, toS] = flip ? [target.rhs, target.lhs] : [target.lhs, target.rhs];
      const moves = [[oR, toR], [eqR, target.eq], [oS, toS]];
      for (const [from, to] of moves) {
        scene.tweens.add({ targets: from, x: to.x, y: to.y, duration: C_MOVE, ease: "Quad.InOut" });
      }
    });

    // 4) la nuova equazione prende il posto dei pezzi, blu; la riga tenuta riappare
    this.later(C_HIGHLIGHT + C_FADE + C_MOVE, () => {
      for (const v of old) for (const t of [v.lhs, v.eq, v.rhs]) { scene.tweens.killTweensOf(t); t.destroy(); }
      for (const t of this.texts(lo)) t.setAlpha(1);
      this.setRowColor(lo, CONFRONTO_COLOR);
      this.pulse(this.texts(lo), 1.3, 220);
      for (const t of this.texts(hi)) scene.tweens.add({ targets: t, alpha: { from: 0, to: 1 }, duration: 500 });
    });

    // 5) torna nera: si lavora sulla nuova equazione (nel 3x3 puo' partire subito un altro confronto)
    this.later(C_HIGHLIGHT + C_FADE + C_MOVE + C_HOLD, () => {
      this.setRowColor(lo, INK);
      this.chainSeen.add(eqKey(this.rows[lo]));
      this.settle([lo, hi], true);
    });
  }

  /** sostituzione numerica: numero trovato e variabile da sostituire evidenziati; il numero vola
   *  nell'altra riga ed entra tra parentesi; si svolge il prodotto; la riga torna nera semplificata */
  playSubstitution(rule) {
    const { i, j, sub } = rule;
    this.phase = "anim";
    const scene = this.scene;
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

    // 4) fine: la riga di arrivo e' semplificata; se il numero serve anche altrove, si riparte
    this.later(start + S_STEP * steps.length, () => {
      this.rows = applyRule(this.rows, rule);
      this.showRow(j);
      this.setRowColor(i, INK);
      this.layout();
      this.chainSeen.add(eqKey(this.rows[j]));
      this.settle([j], true);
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
