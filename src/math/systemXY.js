// Sistemi lineari 2x2 in x e y (modalita' Sistemi): espressioni a·x + b·y + c,
// equazioni tra due di esse e le regole del confronto e della sostituzione numerica automatici.
//
//   LinXY  a·x + b·y + c         forma canonica: i termini simili sono sempre gia' sommati
//   EqXY   (LinXY) = (LinXY)     una riga del sistema: il colpo agisce su entrambi i membri
//
// Regole (SystemEnemy le applica dopo ogni colpo, sulla riga appena colpita):
//   confronto     un membro della riga e' identico a un membro dell'altra, contiene una
//                 variabile e "altro membro = altro membro" ha una variabile sola
//   sostituzione  la riga e' v = numero e l'altra riga contiene v: il numero entra tra
//                 parentesi al posto di v (solo numerica: il primo passaggio e' sempre il
//                 confronto, la sostituzione serve per l'ultima variabile)
//
// Nessuna dipendenza da Phaser: si prova da Node (tests/systems.mjs).
import { Op } from "../config/settings.js";
import Frac from "./fraction.js";
import { magnitudeTokens, termTokens, linXYTokens } from "./tokens.js";

export const VARS = ["x", "y"];
const other = (side) => (side === "lhs" ? "rhs" : "lhs");

export class LinXY {
  constructor(a = 0, b = 0, c = 0) {
    this.a = Frac.from(a); // coefficiente della x
    this.b = Frac.from(b); // coefficiente della y
    this.c = Frac.from(c); // termine noto
  }

  static v(name, coef = 1) {
    return name === "x" ? new LinXY(coef, 0, 0) : new LinXY(0, coef, 0);
  }

  /** coefficiente di "x", "y" o del termine noto (null) */
  coef(v) {
    return v === "x" ? this.a : v === "y" ? this.b : this.c;
  }

  plus(o) { return new LinXY(this.a.add(o.a), this.b.add(o.b), this.c.add(o.c)); }
  minus(o) { return new LinXY(this.a.sub(o.a), this.b.sub(o.b), this.c.sub(o.c)); }
  scale(k) { return new LinXY(this.a.mul(k), this.b.mul(k), this.c.mul(k)); }

  /** proiettile: un intero, oppure "x" / "y" (solo + e -: x·x e ÷x non esistono qui) */
  apply(op, value) {
    if (value === "x" || value === "y") {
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

  equals(o) { return this.a.equals(o.a) && this.b.equals(o.b) && this.c.equals(o.c); }
  has(v) { return !this.coef(v).isZero(); }
  isConstant() { return this.a.isZero() && this.b.isZero(); }
  /** solo la variabile v, coefficiente 1, niente altro */
  isVar(v) {
    const w = v === "x" ? "y" : "x";
    return this.coef(v).isOne() && this.coef(w).isZero() && this.c.isZero();
  }
  termCount() { return [this.a, this.b, this.c].filter((k) => !k.isZero()).length; }
  isIntegral() { return this.a.isInteger() && this.b.isInteger() && this.c.isInteger(); }
  maxAbs() { return Math.max(...[this.a, this.b, this.c].map((k) => Math.abs(k.num / k.den))); }

  /** v sostituita dall'espressione expr (gia' sommato: la forma canonica) */
  substitute(v, expr) {
    const k = this.coef(v);
    if (k.isZero()) return this;
    return this.minus(LinXY.v(v, k)).plus(expr.scale(k));
  }

  toString() { return `${this.a}x + ${this.b}y + ${this.c}`; }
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

  /** coefficiente netto di v (portando tutto a sinistra) */
  net(v) { return this.lhs.coef(v).sub(this.rhs.coef(v)); }
  /** variabili che restano davvero (coefficiente netto non nullo) */
  vars() { return VARS.filter((v) => !this.net(v).isZero()); }
  /** v compare scritta in almeno un membro */
  mentions(v) { return this.lhs.has(v) || this.rhs.has(v); }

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
//   { coef, v }        termine (v = "x", "y" o null per il numero)
//   { coef, group }    coef(...) con group lista di termini
//   hl: true           termine (o contenuto della parentesi) da evidenziare

function linItems(lin) {
  const out = [];
  for (const v of ["x", "y", null]) if (lin.has(v)) out.push({ coef: lin.coef(v), v });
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

/** confronto dopo un colpo sulla riga R (S e' l'altra riga), oppure null.
 *  { sideR, sideS, result, keep: "R" | "S" }: result = altro membro di R = altro membro di S;
 *  keep e' la riga originale da tenere (altro membro piu' semplice; a parita' R) */
export function findConfronto(R, S) {
  for (const sideR of ["lhs", "rhs"]) {
    for (const sideS of ["lhs", "rhs"]) {
      const m = R.side(sideR);
      if (m.isConstant() || !m.equals(S.side(sideS))) continue;
      const oR = R.side(other(sideR));
      const oS = S.side(other(sideS));
      const result = new EqXY(oR, oS);
      if (result.vars().length !== 1) continue;
      return { sideR, sideS, result, keep: oR.termCount() <= oS.termCount() ? "R" : "S" };
    }
  }
  return null;
}

/** sostituzione numerica dopo un colpo sulla riga R: { v, side, expr } se R e' v = numero
 *  (o numero = v) e S contiene v, altrimenti null */
export function findSubstitution(R, S) {
  const iso = R.isolated();
  return iso && iso.expr.isConstant() && S.mentions(iso.v) ? iso : null;
}

/** x = a in una riga e y = b nell'altra */
export function isSystemSolved(e1, e2) {
  const s1 = e1.solvedRow();
  const s2 = e2.solvedRow();
  return Boolean(s1 && s2 && s1.v !== s2.v);
}

// --- generatore ---

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rint = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
const nonZero = (lo, hi) => { let n = 0; while (n === 0) n = rint(lo, hi); return n; };
/** coefficienti che si tolgono con ÷2, ÷3 e ×(-1): solo fattori 2 e 3 */
const DIVISIBLE = [1, 2, 3, 4, 6, 8, 9, 12];
const MAX_COEF = 12;

/** colpo casuale per travestire una riga; il giocatore lo annulla col colpo inverso */
function disguiseShot(level) {
  const kinds = ["num"];
  if (level >= 2) kinds.push("var");
  if (level >= 3) kinds.push("mul");
  const kind = pick(kinds);
  if (kind === "var") return { op: pick([Op.ADD, Op.SUB]), value: pick(VARS) };
  if (kind === "mul") return { op: Op.MUL, value: pick([2, 3]) };
  return { op: Op.ADD, value: pick([-3, -2, -1, 1, 2, 3]) };
}

/** colpo che annulla s */
function inverseShot(s) {
  if (s.op === Op.MUL) return { op: Op.DIV, value: s.value };
  if (typeof s.value === "string") return { op: s.op === Op.ADD ? Op.SUB : Op.ADD, value: s.value };
  return { op: Op.SUB, value: s.value };
}

function okRow(eq) {
  return [eq.lhs, eq.rhs].every((m) => m.isIntegral() && m.maxAbs() <= MAX_COEF);
}

/** forme "obiettivo" (quelle a cui il giocatore deve arrivare):
 *  k·v = p1·w + q1 e k·v = p2·w + q2, con p1 - p2 divisibile (il confronto da' una sola variabile) */
function goalRows(level) {
  const x0 = nonZero(-5, 5);
  const y0 = rint(-5, 5);
  const sol = { x: x0, y: y0 };
  const v = pick(VARS);
  const w = v === "x" ? "y" : "x";
  const k = level === 1 ? pick([1, 2]) : pick([2, 3]);
  const p1 = pick([-2, -1, 1, 2, 3]);
  const p2 = pick([-2, -1, 1, 2, 3].filter((p) => p !== p1));
  if (!DIVISIBLE.includes(Math.abs(p1 - p2))) return null;
  const row = (p) => new EqXY(LinXY.v(v, k), LinXY.v(w, p).plus(new LinXY(0, 0, k * sol[v] - p * sol[w])));
  return { rows: [row(p1), row(p2)], sol, k };
}

/** sistema di livello 1..3, da risolvere col confronto (poi sostituzione numerica).
 *  { rows: [EqXY, EqXY], solution: {x, y}, goal: [EqXY, EqXY], fixes: [[colpi riga 0], [colpi riga 1]] }
 *  fixes: i colpi che riportano ogni riga alla forma obiettivo (servono ai test) */
export function generateSystem(level = 1) {
  for (let tries = 0; tries < 500; tries++) {
    const g = goalRows(level);
    if (!g || !g.rows.every(okRow)) continue;
    let counts;
    // livello 1 con k = 1: la seconda riga parte gia' come "v = ...", si traveste solo la prima
    if (level === 1) counts = g.k === 1 ? [1, 0] : pick([[1, 0], [0, 1]]);
    else if (level === 2) counts = [1, 1];
    else counts = pick([[2, 1], [1, 2]]);

    const rows = [];
    const fixes = [];
    let ok = true;
    for (let i = 0; i < 2 && ok; i++) {
      let r = g.rows[i];
      const fix = [];
      for (let n = 0; n < counts[i]; n++) {
        const sh = disguiseShot(level);
        r = r.apply(sh.op, sh.value);
        fix.unshift(inverseShot(sh));
      }
      // travestimento che si annulla da solo (+x poi -x) o con numeri troppo grandi: si riprova
      if (!okRow(r) || (counts[i] > 0 && r.equals(g.rows[i]))) ok = false;
      rows.push(r);
      fixes.push(fix);
    }
    if (!ok) continue;
    // all'inizio nessun confronto gia' pronto e righe diverse
    if (findConfronto(rows[0], rows[1]) || findConfronto(rows[1], rows[0])) continue;
    if (rows[0].equals(rows[1])) continue;
    return { rows, solution: g.sol, goal: g.rows, fixes };
  }
  // ripiego sicuro: x + 1 = y + 3 ; x = 2y - 1  (-1 sopra -> x = y + 2: confronto; x = 5, y = 3)
  const rows = [new EqXY(new LinXY(1, 0, 1), new LinXY(0, 1, 3)), new EqXY(new LinXY(1, 0, 0), new LinXY(0, 2, -1))];
  return { rows, solution: { x: 5, y: 3 }, goal: null, fixes: null };
}
