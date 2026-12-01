// Sistemi lineari 2x2 (x, y) e 3x3 (x, y, z) della modalita' Sistemi: espressioni
// a·x + b·y + d·z + c, equazioni tra due di esse e le regole del confronto e della
// sostituzione numerica automatici.
//
//   LinXY  a·x + b·y + d·z + c   forma canonica: i termini simili sono sempre gia' sommati
//   EqXY   (LinXY) = (LinXY)     una riga del sistema: il colpo agisce su entrambi i membri
//
// Regole (SystemEnemy le applica dopo ogni colpo, con nextRule / applyRule):
//   confronto     un membro di una riga e' identico a un membro di un'altra, contiene una
//                 variabile, e "altro membro = altro membro" ha meno variabili di entrambe le
//                 righe (ma almeno una): 2x2 da 2 a 1 variabile, 3x3 da 3 a 2 e poi da 2 a 1.
//                 Il sistema resta equivalente: {M = P, M = Q} <=> {P = Q, M = P}
//   sostituzione  una riga e' v = numero e un'altra contiene v: il numero entra tra
//                 parentesi al posto di v (solo numerica: serve per le ultime variabili)
//
// Nessuna dipendenza da Phaser: si prova da Node (tests/systems.mjs).
import { Op } from "../config/settings.js";
import Frac from "./fraction.js";
import { magnitudeTokens, termTokens, linXYTokens } from "./tokens.js";

export const VARS = ["x", "y", "z"];
const other = (side) => (side === "lhs" ? "rhs" : "lhs");

export class LinXY {
  /** a·x + b·y + c + d·z (la z in fondo: i sistemi 2x2 non la passano) */
  constructor(a = 0, b = 0, c = 0, d = 0) {
    this.a = Frac.from(a); // coefficiente della x
    this.b = Frac.from(b); // coefficiente della y
    this.c = Frac.from(c); // termine noto
    this.d = Frac.from(d); // coefficiente della z
  }

  static v(name, coef = 1) {
    if (name === "x") return new LinXY(coef, 0, 0, 0);
    if (name === "y") return new LinXY(0, coef, 0, 0);
    return new LinXY(0, 0, 0, coef);
  }

  /** coefficiente di "x", "y", "z" o del termine noto (null) */
  coef(v) {
    if (v === "x") return this.a;
    if (v === "y") return this.b;
    if (v === "z") return this.d;
    return this.c;
  }

  coefs() { return [this.a, this.b, this.d, this.c]; }

  plus(o) { return new LinXY(this.a.add(o.a), this.b.add(o.b), this.c.add(o.c), this.d.add(o.d)); }
  minus(o) { return new LinXY(this.a.sub(o.a), this.b.sub(o.b), this.c.sub(o.c), this.d.sub(o.d)); }
  scale(k) { return new LinXY(this.a.mul(k), this.b.mul(k), this.c.mul(k), this.d.mul(k)); }

  /** proiettile: un intero, oppure "x" / "y" / "z" (solo + e -: x·x e ÷x non esistono qui) */
  apply(op, value) {
    if (VARS.includes(value)) {
      if (op === Op.ADD) return this.plus(LinXY.v(value));
      if (op === Op.SUB) return this.minus(LinXY.v(value));
      return this;
    }
    if (typeof value !== "number") return this;
    if (op === Op.ADD) return this.plus(new LinXY(0, 0, value));
    if (op === Op.SUB) return this.minus(new LinXY(0, 0, value));
    if (op === Op.MUL) return this.scale(value);
    if (op === Op.DIV) return value === 0 ? this : this.scale(new Frac(1, value));
    return this;
  }

  equals(o) { return this.a.equals(o.a) && this.b.equals(o.b) && this.c.equals(o.c) && this.d.equals(o.d); }
  has(v) { return !this.coef(v).isZero(); }
  isConstant() { return VARS.every((v) => !this.has(v)); }
  /** solo la variabile v, coefficiente 1, niente altro */
  isVar(v) {
    return this.coef(v).isOne() && this.c.isZero() && VARS.every((w) => w === v || !this.has(w));
  }
  termCount() { return this.coefs().filter((k) => !k.isZero()).length; }
  isIntegral() { return this.coefs().every((k) => k.isInteger()); }
  maxAbs() { return Math.max(...this.coefs().map((k) => Math.abs(k.num / k.den))); }
  /** quanti coefficienti sono frazioni */
  fractionCount() { return this.coefs().filter((k) => !k.isInteger()).length; }
  /** valore con le variabili sostituite dai numeri di sol ({x, y, z}) */
  valueAt(sol) {
    return VARS.reduce((acc, v) => acc.add(this.coef(v).mul(sol[v] ?? 0)), this.c);
  }

  /** v sostituita dall'espressione expr (gia' sommato: la forma canonica) */
  substitute(v, expr) {
    const k = this.coef(v);
    if (k.isZero()) return this;
    return this.minus(LinXY.v(v, k)).plus(expr.scale(k));
  }

  toString() { return `${this.a}x + ${this.b}y + ${this.d}z + ${this.c}`; }
  toTokens() { return linXYTokens(this); }
}

export class EqXY {
  constructor(lhs, rhs) {
    this.lhs = lhs instanceof LinXY ? lhs : new LinXY(0, 0, lhs);
    this.rhs = rhs instanceof LinXY ? rhs : new LinXY(0, 0, rhs);
  }

  side(name) { return name === "lhs" ? this.lhs : this.rhs; }

  apply(op, value) {
    if (op === Op.DIV && value === 0) return this;
    return new EqXY(this.lhs.apply(op, value), this.rhs.apply(op, value));
  }

  /** tutto a sinistra: lhs - rhs */
  netLin() { return this.lhs.minus(this.rhs); }
  /** coefficiente netto di v (portando tutto a sinistra) */
  net(v) { return this.lhs.coef(v).sub(this.rhs.coef(v)); }
  /** variabili che restano davvero (coefficiente netto non nullo) */
  vars() { return VARS.filter((v) => !this.net(v).isZero()); }
  /** v compare scritta in almeno un membro */
  mentions(v) { return this.lhs.has(v) || this.rhs.has(v); }
  isIntegral() { return this.lhs.isIntegral() && this.rhs.isIntegral(); }
  maxAbs() { return Math.max(this.lhs.maxAbs(), this.rhs.maxAbs()); }
  fractionCount() { return this.lhs.fractionCount() + this.rhs.fractionCount(); }

  /** variabile isolata: un membro e' esattamente v e l'altro non contiene v.
   *  { v, side (il membro con v), expr (l'altro membro) } oppure null */
  isolated() {
    for (const side of ["lhs", "rhs"]) {
      const m = this.side(side);
      const o = this.side(other(side));
      for (const v of VARS) if (m.isVar(v) && !o.has(v)) return { v, side, expr: o };
    }
    return null;
  }

  /** riga risolta: v = numero (o numero = v) -> { v, k } */
  solvedRow() {
    const iso = this.isolated();
    return iso && iso.expr.isConstant() ? { v: iso.v, k: iso.expr.c } : null;
  }

  substitute(v, expr) {
    return new EqXY(this.lhs.substitute(v, expr), this.rhs.substitute(v, expr));
  }

  /** la riga con i termini in v evidenziati (hl: true): dove entrera' l'espressione */
  varHighlight(v) {
    const mark = (lin) => itemsTokens(linItems(lin).map((it) => (it.v === v ? { ...it, hl: true } : it)));
    return { lhs: mark(this.lhs), rhs: mark(this.rhs) };
  }

  /** come varHighlight, ma per piu' variabili e solo nel membro side */
  termsHighlight(vars, side) {
    const mark = (lin) => itemsTokens(linItems(lin).map((it) => (vars.includes(it.v) ? { ...it, hl: true } : it)));
    return side === "lhs" ? { lhs: mark(this.lhs), rhs: this.rhs.toTokens() } : { lhs: this.lhs.toTokens(), rhs: mark(this.rhs) };
  }

  /** passaggi della sostituzione da mostrare, ognuno { lhs: tokens, rhs: tokens }:
   *  1) parentesi al posto di v   2) prodotti svolti   3) termini simili sommati.
   *  Nei passi 1 e 2 i token che vengono dall'espressione sostituita hanno hl: true;
   *  il passo 3 e' la forma canonica, senza evidenziazione. I passi uguali al precedente sono tolti */
  substitutionSteps(v, expr) {
    const steps = [];
    const push = (lhs, rhs) => {
      const step = { lhs, rhs };
      const key = JSON.stringify(step);
      if (steps.length && steps[steps.length - 1].key === key) return;
      steps.push({ ...step, key });
    };
    const inner = linItems(expr);
    const grouped = (lin) => linItems(lin).map((it) => (it.v === v ? { coef: it.coef, group: inner, hl: true } : it));
    push(itemsTokens(grouped(this.lhs)), itemsTokens(grouped(this.rhs)));
    push(itemsTokens(distribute(grouped(this.lhs))), itemsTokens(distribute(grouped(this.rhs))));
    const done = this.substitute(v, expr);
    push(done.lhs.toTokens(), done.rhs.toTokens());
    return steps.map(({ lhs, rhs }) => ({ lhs, rhs }));
  }

  equals(o) { return this.lhs.equals(o.lhs) && this.rhs.equals(o.rhs); }
  toString() { return `${this.lhs} = ${this.rhs}`; }
  toTokens() {
    return [...this.lhs.toTokens(), { t: "op", s: "=" }, ...this.rhs.toTokens()];
  }
}

// --- passaggi intermedi: membri come liste di termini non ancora sommati ---
//   { coef, v }        termine (v = "x", "y", "z" o null per il numero)
//   { coef, group }    coef(...) con group lista di termini
//   hl: true           termine (o contenuto della parentesi) da evidenziare

function linItems(lin) {
  const out = [];
  for (const v of [...VARS, null]) if (lin.has(v)) out.push({ coef: lin.coef(v), v });
  return out;
}

function distribute(items) {
  const out = [];
  for (const it of items) {
    if (it.group) for (const g of it.group) out.push({ coef: g.coef.mul(it.coef), v: g.v, hl: it.hl });
    else out.push(it);
  }
  return out;
}

const mark = (tokens) => tokens.map((t) => ({ ...t, hl: true }));

function itemsTokens(items) {
  const out = [];
  for (const it of items) {
    const first = out.length === 0;
    if (!it.group) {
      const t = termTokens(it.coef, it.v, first);
      out.push(...(it.hl ? mark(t) : t));
      continue;
    }
    if (first) {
      if (it.coef.sign() < 0) out.push({ t: "sign", s: "-" });
    } else {
      out.push({ t: "op", s: it.coef.sign() < 0 ? "-" : "+" });
    }
    if (!it.coef.abs().isOne()) out.push(...magnitudeTokens(it.coef, null));
    const inner = itemsTokens(it.group);
    out.push({ t: "text", s: "(" }, ...(it.hl ? mark(inner) : inner), { t: "text", s: ")" });
  }
  if (out.length === 0) out.push({ t: "text", s: "0" });
  return out;
}

// --- regole del sistema ---

/** chiave di un'equazione a meno di multipli: i colpi del giocatore (± numeri e lettere su
 *  entrambi i membri, × e ÷) non la cambiano. Serve a riconoscere le equazioni gia' viste */
export function eqKey(eq) {
  const N = eq.netLin();
  const lead = N.coefs().find((k) => !k.isZero());
  if (!lead) return "0";
  return N.scale(Frac.from(1).div(lead)).coefs().map(String).join(",");
}

/** confronto tra la riga R (quella appena colpita) e la riga S, oppure null.
 *  { sideR, sideS, result, keep: "R" | "S" }: result = altro membro di R = altro membro di S;
 *  keep e' la riga originale da tenere, l'altra lascia il posto a result.
 *  Scatta se result elimina almeno una variabile delle due righe (e ne ha almeno una) e non e'
 *  tra le equazioni seen (chiavi eqKey: quelle della catena automatica in corso, vedi runRules).
 *  strict (confronti automatici in catena): il risultato deve avere meno variabili della riga
 *  che sostituisce, niente scambi "di lato" (2 variabili -> 2 variabili). Si sostituisce la riga con piu' variabili; a parita' si tiene
 *  quella con l'altro membro piu' semplice (a parita' R) */
export function findConfronto(R, S, seen = null, strict = false) {
  const nR = R.vars().length;
  const nS = S.vars().length;
  const union = new Set([...R.vars(), ...S.vars()]).size;
  for (const sideR of ["lhs", "rhs"]) {
    for (const sideS of ["lhs", "rhs"]) {
      const m = R.side(sideR);
      if (m.isConstant() || !m.equals(S.side(sideS))) continue;
      const oR = R.side(other(sideR));
      const oS = S.side(other(sideS));
      const result = new EqXY(oR, oS);
      const n = result.vars().length;
      if (n < 1 || n >= union) continue;
      if (strict && n >= Math.max(nR, nS)) continue; // in catena: solo se le variabili calano
      if (seen && seen.has(eqKey(result))) continue;
      let keep;
      if (nR > nS) keep = "S";
      else if (nS > nR) keep = "R";
      else keep = oR.termCount() <= oS.termCount() ? "R" : "S";
      return { sideR, sideS, result, keep };
    }
  }
  return null;
}

/** membri identici tra R e S che pero' non danno un confronto, perche' ogni variabile del
 *  membro uguale compare anche nell'altro membro (e quindi non sparisce niente):
 *  { sideR, sideS, vars: [variabili colpevoli] } oppure null. Serve per avvisare il giocatore */
export function blockedConfronto(R, S, seen = null) {
  if (findConfronto(R, S, seen) || findConfronto(S, R, seen)) return null;
  const union = new Set([...R.vars(), ...S.vars()]).size;
  for (const sideR of ["lhs", "rhs"]) {
    for (const sideS of ["lhs", "rhs"]) {
      const m = R.side(sideR);
      if (m.isConstant() || !m.equals(S.side(sideS))) continue;
      const result = new EqXY(R.side(other(sideR)), S.side(other(sideS)));
      const left = result.vars();
      if (left.length < union) continue; // eliminerebbe qualcosa: e' solo un'equazione gia' vista
      const vars = VARS.filter((v) => m.has(v) && left.includes(v));
      if (vars.length) return { sideR, sideS, vars };
    }
  }
  return null;
}

/** sostituzione numerica dalla riga R: { v, side, expr } se R e' v = numero
 *  (o numero = v) e S contiene v, altrimenti null */
export function findSubstitution(R, S) {
  const iso = R.isolated();
  return iso && iso.expr.isConstant() && S.mentions(iso.v) ? iso : null;
}

/** ogni riga e' "variabile = numero", con variabili tutte diverse.
 *  isSystemSolved([righe]) oppure isSystemSolved(riga1, riga2, ...) */
export function isSystemSolved(...args) {
  const rows = Array.isArray(args[0]) ? args[0] : args;
  const seen = new Set();
  for (const r of rows) {
    const s = r.solvedRow();
    if (!s || seen.has(s.v)) return false;
    seen.add(s.v);
  }
  return rows.length > 0;
}

/** la prossima regola da applicare, oppure null se non ce n'e' nessuna:
 *   { type: "confronto", i, j, c }  i = riga "R" (cambiata), j = riga "S"
 *   { type: "sub", i, j, sub }      il numero della riga i entra nella riga j
 *   { type: "solved" }
 *  changed: le righe appena cambiate (un indice, una lista, o null = tutte). I confronti si
 *  cercano solo tra una riga cambiata e le altre: due righe che nessuno ha toccato non si
 *  confrontano di nuovo da sole (cosi' un colpo su un'altra riga non disfa un confronto).
 *  seen, strict: vedi findConfronto e runRules. Prima i confronti, poi le sostituzioni */
export function nextRule(rows, changed = null, seen = null, strict = false) {
  const all = [...rows.keys()];
  const ch = changed == null ? all : (Array.isArray(changed) ? changed : [changed]).filter((k) => k < rows.length);
  for (const i of ch) {
    for (const j of all) {
      if (i === j) continue;
      const c = findConfronto(rows[i], rows[j], seen, strict);
      if (c) return { type: "confronto", i, j, c };
    }
  }
  const order = [...ch, ...all].filter((k, n, arr) => arr.indexOf(k) === n);
  for (const i of order) {
    for (const j of order) {
      if (i === j) continue;
      const sub = findSubstitution(rows[i], rows[j]);
      if (sub) return { type: "sub", i, j, sub };
    }
  }
  return isSystemSolved(rows) ? { type: "solved" } : null;
}

/** dopo un colpo sulle righe changed: applica le regole automatiche una dopo l'altra (senza
 *  animazioni: SystemEnemy fa lo stesso, animato). Il primo confronto e' quello costruito dal
 *  giocatore: basta che elimini una variabile. Quelli dopo, a catena, devono far calare le
 *  variabili (strict) e non possono ricreare un'equazione gia' presente o gia' uscita: dopo un
 *  confronto il risultato e la riga tenuta hanno un membro in comune, e senza questi divieti
 *  si disferebbe subito o si rimescolerebbero le righe.
 *  onRule(rule, rows) per seguire i passi. { rows, loop } */
export function runRules(rows, changed, onRule = null) {
  const seen = new Set(rows.map(eqKey));
  let ch = changed;
  for (let guard = 0; guard < 30; guard++) {
    const rule = nextRule(rows, ch, seen, guard > 0);
    if (!rule || rule.type === "solved") return { rows, loop: false };
    rows = applyRule(rows, rule);
    onRule?.(rule, rows);
    if (rule.type === "confronto") {
      seen.add(eqKey(rule.c.result));
      ch = [Math.min(rule.i, rule.j), Math.max(rule.i, rule.j)];
    } else {
      seen.add(eqKey(rows[rule.j]));
      ch = [rule.j];
    }
  }
  return { rows, loop: true };
}

/** righe dopo la regola. Confronto: il risultato va al posto piu' in alto tra i e j, la riga
 *  tenuta nell'altro; le righe non coinvolte restano dove sono. result: per girare il risultato */
export function applyRule(rows, rule, result = null) {
  const out = [...rows];
  if (rule.type === "confronto") {
    const { i, j, c } = rule;
    const kept = c.keep === "R" ? rows[i] : rows[j];
    out[Math.min(i, j)] = result || c.result;
    out[Math.max(i, j)] = kept;
  } else if (rule.type === "sub") {
    out[rule.j] = rows[rule.j].substitute(rule.sub.v, rule.sub.expr);
  }
  return out;
}

// --- partita simulata: il generatore la usa per scartare i sistemi brutti ---

/** si toglie con ÷2, ÷3 e ×(-1): solo fattori 2 e 3 */
export function smoothInt(n) {
  n = Math.abs(n);
  if (!Number.isInteger(n) || n === 0) return false;
  while (n % 2 === 0) n /= 2;
  while (n % 3 === 0) n /= 3;
  return n === 1;
}
const smoothFrac = (f) => smoothInt(f.num) && smoothInt(f.den);
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const lcm = (a, b) => Math.abs(a * b) / gcd(a, b);
const sameVars = (r, s) => r.vars().join() === s.vars().join();

const PLAY_MAX_COEF = 24; // oltre, il giocatore simulato si arrende: numeri troppo grandi
// coefficienti comuni che il giocatore simulato prova per pareggiare due righe
const PLAY_TARGETS = [1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 15, 16, 18, 20, 24];

/** riga senza frazioni (moltiplicata per i denominatori, se si puo' con ×2 e ×3), o null */
function clearDenominators(r) {
  const den = [...r.lhs.coefs(), ...r.rhs.coefs()].reduce((acc, k) => lcm(acc, k.den), 1);
  if (den === 1) return r;
  return smoothInt(den) ? r.apply(Op.MUL, den) : null;
}

/** riga r riscritta come L·t = resto (quello che fa il giocatore prima di un confronto) */
function isolateAs(r, t, L) {
  const N = r.netLin();
  const n = N.coef(t);
  const rest = N.minus(LinXY.v(t, n)).scale(Frac.from(L).div(n).neg());
  return new EqXY(LinXY.v(t, L), rest);
}

/** il modo piu' semplice di preparare un confronto: due righe con una variabile t in comune,
 *  da portare allo stesso coefficiente L in entrambe (meglio se le righe hanno le stesse
 *  variabili). Il confronto che ne esce deve essere valido (findConfronto con seen).
 *  { i, j, ri, rj, scaled } oppure null */
function bestPairing(rows, seen = null, maxCoef = PLAY_MAX_COEF, done = null) {
  let best = null;
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const R = clearDenominators(rows[i]);
      const S = clearDenominators(rows[j]);
      if (!R || !S) continue;
      if (R.vars().length < 2 && S.vars().length < 2) continue;
      for (const t of R.vars()) {
        const nR = R.net(t);
        const nS = S.net(t);
        if (nS.isZero()) continue;
        // coefficiente comune L: ogni riga si porta a L·t con ×/÷ 2 e 3 (e ×(-1))
        for (const L of PLAY_TARGETS) {
          const kR = Frac.from(L).div(nR);
          const kS = Frac.from(L).div(nS);
          if (!smoothFrac(kR) || !smoothFrac(kS)) continue;
          const ri = isolateAs(R, t, L);
          const rj = isolateAs(S, t, L);
          if (![ri, rj].every((r) => r.isIntegral() && r.maxAbs() <= maxCoef)) continue;
          const c = findConfronto(ri, rj, seen);
          if (!c) continue;
          if (done?.has(eqKey(c.result))) continue; // gia' fatto: niente avanti e indietro
          const scaled = !kR.abs().isOne() || !kS.abs().isOne();
          // prima i confronti che lasciano meno variabili, poi numeri piccoli e niente pareggi
          const cost = 100 * c.result.vars().length + Math.max(ri.maxAbs(), rj.maxAbs()) + (scaled ? 10 : 0);
          if (!best || cost < best.cost) best = { i, j, ri, rj, scaled, cost };
        }
      }
    }
  }
  return best;
}

/** gioca il sistema come lo gioca SystemEnemy: prima i colpi fixes (per riga di partenza),
 *  poi un giocatore che risolve le righe a una variabile e prepara i confronti.
 *  sys: { rows, solution, fixes?, log? (array: i passi, per il debug), maxCoef? (numeri che il
 *  giocatore accetta, PLAY_MAX_COEF di base: il generatore vuole sistemi con numeri piccoli) }
 *  { problems: [testi], scaled: il giocatore ha dovuto pareggiare coefficienti diversi } */
export function playthrough(sys) {
  const n = sys.rows.length;
  let rows = [...sys.rows];
  let ids = rows.map((_, k) => k); // da quale riga di partenza viene ogni riga (-1: confronto)
  const problems = [];
  let scaled = false;
  let confronti = 0;
  const settle = (changed) => {
    const out = runRules(rows, changed, (rule, after) => {
      sys.log?.push(`  ${rule.type} ${rule.i}-${rule.j} -> ${after.join(" ; ")}`);
      if (rule.type !== "confronto") return;
      confronti++;
      const lo = Math.min(rule.i, rule.j);
      const hi = Math.max(rule.i, rule.j);
      const keptId = rule.c.keep === "R" ? ids[rule.i] : ids[rule.j];
      ids = [...ids];
      ids[lo] = -1;
      ids[hi] = keptId;
    });
    rows = out.rows;
    if (out.loop) problems.push("regole in loop");
  };

  // 1) i colpi previsti, riga per riga (se la riga e' gia' sparita in un confronto, basta)
  for (let id = 0; id < n; id++) {
    for (const shot of sys.fixes?.[id] ?? []) {
      const k = ids.indexOf(id);
      if (k < 0) break;
      rows = [...rows];
      rows[k] = rows[k].apply(shot.op, shot.value);
      settle(k);
    }
    // corrette le prime due righe (forma obiettivo K·v = ...), il primo confronto e' gia' partito
    if (sys.fixes && id === 1 && !ids.includes(-1)) problems.push("nessun confronto dopo le prime due righe");
  }
  if (sys.fixes && rows.filter((r) => r.vars().length === n).length > 1) problems.push("nessun confronto dopo le correzioni");

  // 2) il giocatore: righe a una variabile da risolvere, coppie da preparare al confronto
  const done = new Set(); // confronti gia' preparati
  for (let guard = 0; guard < 12 && !problems.length && !isSystemSolved(rows); guard++) {
    const k = rows.findIndex((r) => r.vars().length === 1 && !r.solvedRow());
    if (k >= 0) {
      const r = rows[k];
      const v = r.vars()[0];
      const K = r.net(v);
      if (!smoothFrac(K)) problems.push(`coefficiente ${K} in ${r}`);
      const value = r.rhs.c.sub(r.lhs.c).div(K);
      if (!value.isInteger()) problems.push(`soluzione non intera ${value}`);
      rows = [...rows];
      rows[k] = new EqXY(LinXY.v(v), value);
      settle(k);
      continue;
    }
    const p = bestPairing(rows, new Set(rows.map(eqKey)), sys.maxCoef, done);
    if (p) done.add(eqKey(findConfronto(p.ri, p.rj).result));
    if (!p) { problems.push(`bloccato: ${rows.join(" ; ")}`); break; }
    scaled ||= p.scaled;
    sys.log?.push(`pareggio ${p.i},${p.j}: ${p.ri} | ${p.rj}`);
    const before = confronti;
    const S = rows[p.j];
    rows = [...rows];
    rows[p.i] = p.ri;
    settle(p.i);
    const j = rows.indexOf(S); // la seconda riga, se nel frattempo non e' gia' sparita
    if (j >= 0) {
      rows = [...rows];
      rows[j] = p.rj;
      settle(j);
    }
    if (confronti === before) { problems.push(`confronto mancato: ${rows.join(" ; ")}`); break; }
  }
  if (!problems.length) {
    if (!isSystemSolved(rows)) problems.push("non risolto");
    else {
      for (const r of rows) {
        const { v, k } = r.solvedRow();
        if (!k.equals(sys.solution[v])) problems.push(`${v} = ${k} invece di ${sys.solution[v]}`);
      }
    }
  }
  return { problems, scaled };
}

// --- generatore ---

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rint = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
const shuffle = (arr) => {
  const a = [...arr];
  for (let k = a.length - 1; k > 0; k--) { const m = rint(0, k); [a[k], a[m]] = [a[m], a[k]]; }
  return a;
};
const MAX_COEF = 12;      // numeri delle righe mostrate
const MAX_GOAL_COEF = 18; // numeri delle righe obiettivo (6x = ... al livello 3)

/** livelli della serie (SystemScene SERIES):
 *   n        righe (e variabili)
 *   K        coefficiente comune della variabile da confrontare, nelle righe obiettivo
 *   coef     coefficienti delle altre variabili nelle righe obiettivo
 *   sol      soluzioni tra -sol e sol
 *   plan     colpi che travestono le righe (vedi disguisePlan)
 *   noScale  il giocatore non deve mai pareggiare coefficienti diversi
 *   chain    3x3 "lungo": nessuna coppia di righe toglie due variabili in un colpo, servono
 *            tutti e tre i confronti (3 -> 2, 3 -> 2, poi 2 -> 1) */
export const LEVELS = {
  1: { n: 2, K: [1, 2], coef: [-2, -1, 1, 2, 3], sol: 5, plan: "one" },
  2: { n: 2, K: [2, 3, 4, 6], coef: [-6, -4, -3, -2, -1, 1, 2, 3, 4, 6], sol: 3, plan: "match" },
  3: { n: 2, K: [1, 2, 3], coef: [-2, -1, 1, 2, 3], sol: 4, plan: "fraction" },
  // 3x3: niente coefficienti nulli, ogni riga obiettivo ha tutte e tre le variabili (con una
  // riga a due variabili il confronto con una a tre non scatterebbe: vedi findConfronto)
  4: { n: 3, K: [1], coef: [-1, 1, 2], sol: 4, plan: "two", noScale: true },
  5: { n: 3, K: [1, 2, 3], coef: [-2, -1, 1, 2, 3], sol: 4, plan: "allFraction", chain: true },
};
export const MAX_LEVEL = Object.keys(LEVELS).length;

/** righe obiettivo (quelle che il giocatore deve raggiungere): K·v = M_i, con M_i nelle altre
 *  variabili; le M_i sono diverse (2x2) o "indipendenti" (3x3), cosi' i confronti funzionano */
function goalRows(cfg) {
  const vars = VARS.slice(0, cfg.n);
  const sol = Object.fromEntries(vars.map((v) => [v, rint(-cfg.sol, cfg.sol)]));
  if (vars.filter((w) => sol[w] === 0).length > 1) return null; // soluzioni tutte a zero: noioso
  const v = pick(vars);
  const others = vars.filter((w) => w !== v);
  const K = pick(cfg.K);
  const Ms = [];
  for (let i = 0; i < cfg.n; i++) {
    let M = new LinXY();
    for (const w of others) M = M.plus(LinXY.v(w, pick(cfg.coef)));
    if (M.isConstant()) return null;
    // termine noto che fa tornare la soluzione
    M = M.plus(new LinXY(0, 0, Frac.from(K * sol[v]).sub(M.valueAt(sol))));
    Ms.push(M);
  }
  // parti con le variabili tutte diverse (2x2) / indipendenti (3x3)
  const parts = Ms.map((M) => others.map((w) => M.coef(w).num));
  if (cfg.n === 2 && parts[0][0] === parts[1][0]) return null;
  if (cfg.n === 3) {
    const [a, b] = [0, 1].map((k) => parts[1][k] - parts[0][k]);
    const [c, d] = [0, 1].map((k) => parts[2][k] - parts[0][k]);
    if (a * d - b * c === 0) return null;
    // confronto "lungo": la differenza di ogni coppia di righe contiene entrambe le variabili
    if (cfg.chain) {
      for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
        if (parts[i][0] === parts[j][0] || parts[i][1] === parts[j][1]) return null;
      }
    }
  }
  // il membro da confrontare a volte a sinistra, a volte a destra
  const rows = Ms.map((M) => (Math.random() < 0.5 ? new EqXY(LinXY.v(v, K), M) : new EqXY(M, LinXY.v(v, K))));
  if (!rows.every((r) => r.maxAbs() <= MAX_GOAL_COEF)) return null;
  return { rows, sol, K, vars };
}

/** colpo casuale per travestire una riga; il giocatore lo annulla col colpo inverso */
function disguiseShot(kinds, vars) {
  const kind = pick(kinds);
  if (kind === "var") return { op: pick([Op.ADD, Op.SUB]), value: pick(vars) };
  return { op: Op.ADD, value: pick([-3, -2, -1, 1, 2, 3]) };
}

/** colpo che annulla s */
function inverseShot(s) {
  if (s.op === Op.MUL) return { op: Op.DIV, value: s.value };
  if (s.op === Op.DIV) return { op: Op.MUL, value: s.value };
  if (typeof s.value === "string") return { op: s.op === Op.ADD ? Op.SUB : Op.ADD, value: s.value };
  return { op: Op.SUB, value: s.value };
}

/** colpi (in ordine) che travestono ogni riga obiettivo, e cosa si chiede alle righe:
 *  { shots: [[colpi riga 0], ...], fraction: indice della riga che deve avere una frazione } */
function disguisePlan(cfg, K, vars) {
  const n = cfg.n;
  const shots = Array.from({ length: n }, () => []);
  const NV = ["num", "var"];
  let fraction = -1;
  if (cfg.plan === "one") {
    // una riga resta "v = ..." (o "2v = ..."): basta un colpo numerico sull'altra
    shots[rint(0, n - 1)].push(disguiseShot(["num"], vars));
  } else if (cfg.plan === "match") {
    // coefficienti diversi da pareggiare: ogni riga divisa per un divisore di K (2x e 3x -> 6x)
    const divs = [1, 2, 3].filter((d) => K % d === 0);
    const d0 = pick(divs);
    const d1 = pick(divs.filter((d) => d !== d0));
    if (d1 === undefined) return null;
    [d0, d1].forEach((d, i) => { if (d > 1) shots[i].push({ op: Op.DIV, value: d }); });
    shots[rint(0, 1)].push(disguiseShot(NV, vars));
  } else if (cfg.plan === "fraction") {
    // una riga con una frazione (÷2 o ÷3), l'altra con un colpo
    fraction = rint(0, 1);
    shots[fraction].push({ op: Op.DIV, value: pick([2, 3]) });
    shots[1 - fraction].push(disguiseShot(NV, vars));
  } else if (cfg.plan === "two") {
    // 3x3 facile: due righe con un colpo, la terza gia' pronta
    for (const i of shuffle([0, 1, 2]).slice(0, 2)) shots[i].push(disguiseShot(NV, vars));
  } else if (cfg.plan === "allFraction") {
    for (const s of shots) s.push(disguiseShot(NV, vars));
    fraction = rint(0, 2);
    shots[fraction].push({ op: Op.DIV, value: pick([2, 3]) });
  }
  return { shots, fraction };
}

/** sistema del livello 1..MAX_LEVEL, da risolvere col confronto (poi sostituzione numerica).
 *  { rows: [EqXY...], solution: {x, y[, z]}, goal: [EqXY...], fixes: [[colpi riga 0], ...], level }
 *  fixes: i colpi che riportano ogni riga alla forma obiettivo (servono ai test) */
export function generateSystem(level = 1) {
  const cfg = LEVELS[level] || LEVELS[1];
  for (let tries = 0; tries < 3000; tries++) {
    const g = goalRows(cfg);
    if (!g) continue;
    const plan = disguisePlan(cfg, g.K, g.vars);
    if (!plan) continue;

    const rows = [];
    const fixes = [];
    let ok = true;
    for (let i = 0; i < cfg.n && ok; i++) {
      let r = g.rows[i];
      const fix = [];
      for (const sh of plan.shots[i]) {
        r = r.apply(sh.op, sh.value);
        fix.unshift(inverseShot(sh));
      }
      // travestimento che si annulla da solo (+x poi -x) o con numeri troppo grandi: si riprova
      if (r.maxAbs() > MAX_COEF || (fix.length > 0 && r.equals(g.rows[i]))) ok = false;
      // niente "0 = ...": un membro vuoto sembra un errore
      if (r.lhs.termCount() === 0 || r.rhs.termCount() === 0) ok = false;
      // frazioni solo dove il livello le vuole, e poche ("una qui e la'")
      if (i === plan.fraction) {
        if (r.isIntegral() || r.fractionCount() > 2) ok = false;
      } else if (!r.isIntegral()) ok = false;
      rows.push(r);
      fixes.push(fix);
    }
    if (!ok) continue;
    // all'inizio nessuna regola gia' pronta e righe tutte diverse
    if (nextRule(rows)) continue;
    if (rows.some((r, i) => rows.some((s, j) => j > i && r.equals(s)))) continue;
    const sys = { rows, solution: g.sol, goal: g.rows, fixes, level };
    const play = playthrough(sys);
    if (play.problems.length) continue;
    if (cfg.noScale && play.scaled) continue; // il primo 3x3 senza pareggi
    return sys;
  }
  return fallback(cfg.n, level);
}

/** ripieghi sicuri, se il generatore non trova niente */
export function fallback(n, level = 1) {
  if (n === 3) {
    // x = y + z + 1 ; x + 1 = 2y - z + 2 ; x - 1 = -y + 2z + 3  (x = 4, y = 2, z = 1)
    const rows = [
      new EqXY(LinXY.v("x"), new LinXY(0, 1, 1, 1)),
      new EqXY(new LinXY(1, 0, 1), new LinXY(0, 2, 2, -1)),
      new EqXY(new LinXY(1, 0, -1), new LinXY(0, -1, 3, 2)),
    ];
    return { rows, solution: { x: 4, y: 2, z: 1 }, goal: null, fixes: null, level };
  }
  // x + 1 = y + 3 ; x = 2y - 1  (-1 sopra -> x = y + 2: confronto; x = 5, y = 3)
  const rows = [new EqXY(new LinXY(1, 0, 1), new LinXY(0, 1, 3)), new EqXY(new LinXY(1, 0, 0), new LinXY(0, 2, -1))];
  return { rows, solution: { x: 5, y: 3 }, goal: null, fixes: null, level };
}
