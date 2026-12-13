// Motore della modalita' Fisica: formule con tante lettere (F = ma, p = F/S, ...) da
// girare fino a isolare una lettera scelta. Nessuna dipendenza da Phaser.
//
// Si divide solo per lettere e numeri, mai per una somma: cosi' ogni lato resta sempre una
// somma di monomi con esponenti interi, anche negativi (F/S = F·S^-1). Un + o un - aggiunge
// un termine, un × o un ÷ sposta gli esponenti: i conti sono esatti e ogni colpo si annulla
// col suo inverso. La frazione si ricompone solo per disegnarla (sideTokens).
//
// Stessa interfaccia delle altre espressioni (fraction.js, linear.js): apply, isSolved, toTokens.
import { Op } from "../config/settings.js";
import Frac from "./fraction.js";

/** proiettile-lettera della Fisica: "m", "λ", "ΔT". Una classe e non una stringa, perche' le
 *  stringhe sono i proiettili x e y di boss e Sistemi, che non si possono caricare per × e ÷ */
export class Sym {
  constructor(s) {
    this.s = s;
  }

  toString() { return this.s; }

  toTokens() { return [{ t: "text", s: this.s }]; }
}

// --- un lato: Map "esponenti separati da virgola" -> coefficiente (Frac) ---

const key = (e) => e.join(",");
const unkey = (k) => k.split(",").map(Number);

function addTerm(side, e, coef) {
  const out = new Map(side);
  const k = key(e);
  const c = (out.get(k) ?? new Frac(0)).add(coef);
  if (c.isZero()) out.delete(k);
  else out.set(k, c);
  return out;
}

const mapTerms = (side, fn) => new Map([...side].map(([k, c]) => {
  const [e, coef] = fn(unkey(k), c);
  return [key(e), coef];
}));

/** un colpo su un lato. value: Sym oppure numero intero */
function applySide(side, vars, op, value) {
  const e = vars.map((v) => (value instanceof Sym && v === value.s ? 1 : 0));
  const coef = value instanceof Sym ? new Frac(1) : new Frac(value);
  if (op === Op.ADD) return addTerm(side, e, coef);
  if (op === Op.SUB) return addTerm(side, e, coef.neg());
  if (op === Op.MUL) return mapTerms(side, (te, c) => [te.map((v, i) => v + e[i]), c.mul(coef)]);
  if (op === Op.DIV) return mapTerms(side, (te, c) => [te.map((v, i) => v - e[i]), c.div(coef)]);
  return side;
}

// --- lettura: "E = m v^2 / 2" (fattori separati da spazi) ---

/** fattori "2", "m", "v^2" -> [lettera o numero, esponente] */
function parseFactors(text) {
  return text.trim().split(/\s+/).map((f) => {
    const [base, exp] = f.split("^");
    return [/^\d+$/.test(base) ? Number(base) : base, exp ? Number(exp) : 1];
  });
}

function parseTerm(text) {
  const [num, den] = text.split("/");
  return [
    ...parseFactors(num),
    ...(den ? parseFactors(den).map(([b, e]) => [b, -e]) : []),
  ];
}

/** "v0 + a t" -> [[segno, fattori], ...] */
function parseSide(text) {
  return text.trim().split(/\s+(?=[+-]\s)/).map((term) => {
    const m = term.match(/^([+-])\s+(.*)$/);
    return [m?.[1] === "-" ? -1 : 1, parseTerm(m ? m[2] : term)];
  });
}

const parseFormula = (text) => text.split("=").map(parseSide);

/** lettere di una formula, nell'ordine in cui sono scritte */
export function formulaLetters(text) {
  return [...new Set(parseFormula(text).flat().flatMap(([, f]) => f.map(([b]) => b)).filter((b) => typeof b === "string"))];
}

/** lettere che si possono chiedere: non quella gia' isolata, non quelle al quadrato (ci
 *  vorrebbe la radice), non quelle in piu' termini (si dovrebbe dividere per una somma) */
export function formulaTargets(text) {
  const sides = parseFormula(text);
  const uses = sides.flatMap((side) => side.flatMap(([, f]) => f));
  const alone = sides.filter((side) => side.length === 1 && side[0][1].length === 1 && side[0][1][0][1] === 1)
    .map((side) => side[0][1][0][0]);
  return formulaLetters(text).filter((v) => {
    const mine = uses.filter(([b]) => b === v);
    return mine.length === 1 && Math.abs(mine[0][1]) === 1 && !alone.includes(v);
  });
}

// --- da lato a pezzi da impaginare (src/ui/mathText.js) ---

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

const text = (s) => ({ t: "text", s });

/** coefficiente intero (senza segno) e lettere, nell'ordine di vars; hl sulla lettera cercata */
function monomial(n, e, vars, target) {
  const out = [];
  vars.forEach((v, i) => {
    if (e[i] <= 0) return;
    const hl = v === target ? { hl: true } : {};
    out.push({ ...text(v), ...hl });
    if (e[i] > 1) out.push({ t: "sup", s: String(e[i]), ...hl });
  });
  return n === 1 && out.length ? out : [text(String(n)), ...out];
}

/** tutto il lato su una frazione sola: (v - u)/t e non v/t - u/t */
function sideTokens(side, vars, target) {
  if (side.size === 0) return [text("0")];
  const terms = [...side].map(([k, c]) => [unkey(k), c]).sort(([p], [q]) => {
    const i = p.findIndex((v, j) => v !== q[j]);
    return i < 0 ? 0 : q[i] - p[i];
  });
  // davanti un termine positivo, se c'e': "ma - F" e non "-F + ma"
  const firstPositive = terms.findIndex(([, c]) => c.sign() > 0);
  if (firstPositive > 0) terms.unshift(...terms.splice(firstPositive, 1));
  const den = vars.map((_, i) => Math.max(0, ...terms.map(([e]) => -e[i])));
  const L = terms.reduce((l, [, c]) => (l * c.den) / gcd(l, c.den), 1);
  const isFrac = L !== 1 || den.some((v) => v > 0);

  const num = [];
  terms.forEach(([e, c], i) => {
    const n = c.mul(L).num;
    // frazione di un termine solo: il meno sta davanti alla frazione, non nel numeratore
    if (i > 0) num.push({ t: "op", s: n < 0 ? "-" : "+" });
    else if (n < 0 && !(isFrac && terms.length === 1)) num.push({ t: "sign", s: "-" });
    num.push(...monomial(Math.abs(n), e.map((v, j) => v + den[j]), vars, target));
  });
  if (!isFrac) return num;
  const frac = { t: "frac", num, den: monomial(L, den, vars, target) };
  return terms.length === 1 && terms[0][1].sign() < 0 ? [{ t: "sign", s: "-" }, frac] : [frac];
}

/** Formula da girare: due lati e la lettera da isolare (target).
 *  vars: tutte le lettere che possono comparire, nell'ordine in cui si scrivono i prodotti */
export class PhysicsEquation {
  constructor(lhs, rhs, vars, target) {
    this.lhs = lhs;
    this.rhs = rhs;
    this.vars = vars;
    this.target = target;
  }

  /** formula: "F = m a". bullets: i proiettili della manche (le lettere che possono entrare) */
  static parse(formula, target, bullets = []) {
    const vars = [...new Set([...formulaLetters(formula), ...bullets.filter((v) => v instanceof Sym).map((v) => v.s)])];
    const [lhs, rhs] = parseFormula(formula).map((side) => side.reduce((acc, [sign, factors]) => {
      const e = vars.map(() => 0);
      let c = new Frac(sign);
      for (const [b, exp] of factors) {
        if (typeof b === "string") e[vars.indexOf(b)] += exp;
        else c = exp > 0 ? c.mul(b ** exp) : c.div(b ** -exp);
      }
      return addTerm(acc, e, c);
    }, new Map()));
    return new PhysicsEquation(lhs, rhs, vars, target);
  }

  apply(op, value) {
    if (value === 0 && (op === Op.MUL || op === Op.DIV)) return this;
    return new PhysicsEquation(
      applySide(this.lhs, this.vars, op, value),
      applySide(this.rhs, this.vars, op, value),
      this.vars, this.target,
    );
  }

  /** lettera cercata da sola su un lato e assente dall'altro (anche a denominatore) */
  isSolved() {
    const i = this.vars.indexOf(this.target);
    const alone = key(this.vars.map((_, j) => (j === i ? 1 : 0)));
    const isAlone = (s) => s.size === 1 && s.get(alone)?.isOne() === true;
    const absent = (s) => [...s.keys()].every((k) => unkey(k)[i] === 0);
    return (isAlone(this.lhs) && absent(this.rhs)) || (isAlone(this.rhs) && absent(this.lhs));
  }

  toTokens() {
    return [
      ...sideTokens(this.lhs, this.vars, this.target),
      { t: "op", s: "=" },
      ...sideTokens(this.rhs, this.vars, this.target),
    ];
  }

  /** per i test e il debug: "v=s/t", "(F+m)/a=2m^2" */
  toString() {
    const str = (toks) => toks.map((k) => {
      if (k.t === "sup") return `^${k.s}`;
      if (k.t !== "frac") return k.s;
      return `${k.num.some((n) => n.t === "op") ? `(${str(k.num)})` : str(k.num)}/${k.den.length > 1 ? `(${str(k.den)})` : str(k.den)}`;
    }).join("");
    return str(this.toTokens());
  }
}
