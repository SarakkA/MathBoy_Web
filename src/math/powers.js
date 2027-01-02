// Modalita' di prova "Potenze e radici" (solo web): equazioni con un solo termine in x,
// potenza o radice, da portare a "x = numero":
//
//   x² = 49      2x³ + 1 = 17      ³√x = 2      3√x - 1 = 8      √(x³) = 8
//
// Oltre a + - × ÷ ci sono due colpi: potenza (Op.POW, eleva i due lati alla n) e radice
// (Op.ROOT, radice n-esima dei due lati).
//
// Ogni lato e' k·base^e + d: base e' "x", un numero positivo che resta sotto radice (√7)
// oppure un altro lato (quando si eleva o si estrae una somma: (x² + 1)³, √(2x²)); e e' una
// frazione, 1/3 = radice cubica. Un numero e basta ha k = 0.
//
// Radice pari: da x² = 9 si arriva a x = ±3 (pm = true sul lato senza x). Se il numero e'
// negativo la radice non esiste: il colpo non ha effetto (note = "no_root").
import { Op } from "../config/settings.js";
import Frac from "./fraction.js";
import { numberTokens } from "./tokens.js";

const ZERO = new Frac(0);
const ONE = new Frac(1);
const LIMIT = 1e7;        // numeratori e denominatori piu' grandi: il colpo non ha effetto
const MAX_EXPONENT = 60;  // idem per esponenti e indici delle radici
const MAX_DEPTH = 2;      // potenze o radici di somme una dentro l'altra
const PRIMES = [2, 3, 5];

class TooBig extends Error {}

const checked = (f) => {
  if (!(Math.abs(f.num) <= LIMIT && f.den <= LIMIT)) throw new TooBig();
  return f;
};

function powFrac(f, n) {
  const num = f.num ** n;
  const den = f.den ** n;
  if (!(Math.abs(num) <= LIMIT && den <= LIMIT)) throw new TooBig();
  return new Frac(num, den);
}

function rootInt(v, n) {
  const r = Math.round(v ** (1 / n));
  return r ** n === v ? r : null;
}

/** radice n-esima esatta di una frazione positiva, o null */
function rootFrac(f, n) {
  const num = rootInt(f.num, n);
  const den = rootInt(f.den, n);
  return num === null || den === null ? null : new Frac(num, den);
}

/** potenza reale di un numero: radici dispari dei negativi ammesse, pari NaN */
function realPow(v, e) {
  if (v >= 0) return v ** (e.num / e.den);
  if (e.den % 2 === 0) return NaN;
  return (-v) ** (e.num / e.den) * (e.num % 2 ? -1 : 1);
}

export class PowSide {
  static number(v) { return new PowSide(ZERO, ONE, ONE, Frac.from(v), false); }
  static x() { return new PowSide(ONE, "x", ONE, ZERO, false); }

  /** forma piu' semplice di k·base^e + d (±k·base^e + d se pm) */
  static make(k, base, e, d = ZERO, pm = false) {
    if (k.isZero()) return PowSide.number(checked(d));
    if (base instanceof PowSide && e.isOne() && !(pm && !base.d.isZero())) {
      // via la potenza: k(k'·base' + d') + d
      return PowSide.make(k.mul(base.k), base.base, base.e, k.mul(base.d).add(d), pm || base.pm);
    }
    if (base instanceof Frac) {
      base = powFrac(base, e.num);
      let q = e.den;
      for (const p of PRIMES) {            // ⁴√4 = √2, √9 = 3
        while (q % p === 0) {
          const r = rootFrac(base, p);
          if (r === null) break;
          base = r;
          q /= p;
        }
      }
      if (q === 1) { k = k.mul(base); base = ONE; }
      e = new Frac(1, q);
      if (base.isOne()) {
        e = ONE;
        if (!pm) return PowSide.number(checked(d.add(k)));
      }
    }
    if (pm) k = k.abs();
    checked(k);
    checked(d);
    if (e.num > MAX_EXPONENT || e.den > MAX_EXPONENT) throw new TooBig();
    const side = new PowSide(k, base, e, d, pm);
    if (side.depth > MAX_DEPTH) throw new TooBig();
    return side;
  }

  constructor(k, base, e, d, pm) {
    this.k = k;
    this.base = base;
    this.e = e;
    this.d = d;
    this.pm = pm;
  }

  isNumber() { return this.k.isZero(); }
  isX() { return this.base === "x" && this.k.isOne() && this.e.isOne() && this.d.isZero(); }
  get depth() { return this.base instanceof PowSide ? 1 + this.base.depth : 0; }

  /** + - × ÷ */
  linear(op, v) {
    const { k, base, e, d, pm } = this;
    if (op === Op.ADD) return PowSide.make(k, base, e, d.add(v), pm);
    if (op === Op.SUB) return PowSide.make(k, base, e, d.sub(v), pm);
    if (op === Op.MUL) return PowSide.make(k.mul(v), base, e, d.mul(v), pm);
    return PowSide.make(k.div(v), base, e, d.div(v), pm);
  }

  pow(n) {
    const { k, base, e, d, pm } = this;
    if (this.isNumber()) return PowSide.number(powFrac(d, n));
    if (d.isZero()) return PowSide.make(powFrac(k, n), base, e.mul(n), ZERO, pm && n % 2 === 1);
    return PowSide.make(ONE, this, new Frac(n));
  }

  /** radice n-esima; con n pari il lato deve valere almeno 0 (lo controlla l'equazione) */
  root(n) {
    const r = new Frac(1, n);
    if (this.isNumber()) {
      if (this.d.isZero()) return this;
      return PowSide.make(new Frac(this.d.sign()), this.d.abs(), r);
    }
    const side = n % 2 === 0 ? this.positiveBranch() : this;
    if (side !== this && side.isNumber()) return side.root(n);
    const { k, base, e, d, pm } = side;
    if (!d.isZero()) return PowSide.make(ONE, side, r);
    // radice pari di -x³: il meno non si puo' portare fuori
    if (n % 2 === 0 && k.sign() < 0) return PowSide.make(ONE, side, r);
    const sign = new Frac(k.sign());
    const a = k.abs();
    const ra = rootFrac(a, n);
    if (ra) return PowSide.make(sign.mul(ra), base, e.mul(r), ZERO, pm);
    // numero sotto radice: tutto sotto una radice sola, √(2√18) = ⁴√72
    if (base instanceof Frac) return PowSide.make(sign, powFrac(a, e.den).mul(base), e.mul(r), ZERO, pm);
    return PowSide.make(sign, PowSide.make(a, base, e), r, ZERO, pm);
  }

  /** ±: se uno dei due valori e' negativo, sotto una radice pari resta solo l'altro */
  positiveBranch() {
    if (!this.pm || this.values().every((v) => v >= 0)) return this;
    return PowSide.make(this.k, this.base, this.e, this.d);
  }

  /** la radice n-esima di questo lato perde il segno? (√(x²) e' |x|: serve il ±) */
  losesSign(n) {
    if (n % 2 || this.isNumber() || !this.d.isZero()) return false;
    if (this.k.sign() < 0 || !rootFrac(this.k, n)) return false; // resta tutto sotto: √(2x²)
    const after = this.e.div(n);
    return this.e.num % 2 === 0 && after.num % 2 === 1 && !isNonNegative(this.base);
  }

  withPm() {
    if (this.pm) return this;
    if (!this.isNumber()) {
      return this.d.isZero()
        ? PowSide.make(this.k, this.base, this.e, ZERO, true)
        : PowSide.make(ONE, this, ONE, ZERO, true);
    }
    return this.d.isZero() ? this : PowSide.make(this.d.abs(), ONE, ONE, ZERO, true);
  }

  /** valori numerici (due se c'e' ±), con x al posto della x */
  values(x = NaN) {
    if (this.isNumber()) return [this.d.num / this.d.den];
    const bases = this.base === "x" ? [x]
      : this.base instanceof Frac ? [this.base.num / this.base.den] : this.base.values(x);
    const k = this.k.num / this.k.den;
    const d = this.d.num / this.d.den;
    const out = bases.map((b) => k * realPow(b, this.e));
    return (this.pm ? [...out, ...out.map((v) => -v)] : out).map((v) => v + d);
  }

  toTokens() {
    if (this.isNumber()) return numberTokens(this.d);
    const out = [];
    if (this.pm) out.push({ t: "pm" });
    else if (this.k.sign() < 0) out.push({ t: "sign", s: "-" });
    const k = this.k.abs();
    const unit = this.base instanceof Frac && this.base.isOne();   // ±3: solo il coefficiente
    const num = [];
    if (k.num !== 1 || unit) num.push({ t: "text", s: String(k.num) });
    if (!unit) num.push(...this.powerTokens());
    if (k.isInteger()) out.push(...num);
    else out.push({ t: "frac", num, den: String(k.den) });
    if (!this.d.isZero()) {
      out.push({ t: "op", s: this.d.sign() < 0 ? "-" : "+" }, ...numberTokens(this.d.abs()));
    }
    return out;
  }

  /** base^e: x³ · √x · ³√(x²) · (x² + 1)³ */
  powerTokens() {
    const { num: p, den: q } = this.e;
    let body = this.base === "x" ? [{ t: "text", s: "x" }] : this.base.toTokens();
    const bare = q > 1 && p === 1;         // sotto la barra della radice, niente parentesi
    if (this.base instanceof PowSide && !bare) body = [{ t: "text", s: "(" }, ...body, { t: "text", s: ")" }];
    if (p !== 1) body = [...body, { t: "sup", s: String(p) }];
    return q === 1 ? body : [{ t: "root", index: q === 2 ? "" : String(q), body }];
  }
}

function isNonNegative(base) {
  if (base === "x") return false;
  if (base instanceof Frac) return true;
  if (base.k.sign() < 0 || base.d.sign() < 0 || base.pm) return false;
  return base.e.num % 2 === 0 || base.e.den % 2 === 0 || isNonNegative(base.base);
}

/** equazione del nemico: un lato con la x, l'altro no */
export class PowerEquation {
  /** xFirst: la x sta a sinistra dell'uguale. note: perche' l'ultimo colpo non ha avuto
   *  effetto ("no_root", "too_big"), altrimenti null */
  constructor(side, other, xFirst = true, note = null) {
    this.side = side;
    this.other = other;
    this.xFirst = xFirst;
    this.note = note;
  }

  refused(note) { return new PowerEquation(this.side, this.other, this.xFirst, note); }

  /** il colpo agisce su entrambi i lati */
  apply(op, v) {
    try {
      let { side, other } = this;
      if (op === Op.POW) {
        side = side.pow(v);
        other = other.pow(v);
      } else if (op === Op.ROOT) {
        if (v % 2 === 0 && other.values().every((y) => y < 0)) return this.refused("no_root");
        const pm = side.losesSign(v);
        side = side.root(v);
        other = other.root(v);
        if (pm) other = other.withPm();
      } else {
        side = side.linear(op, v);
        other = other.linear(op, v);
      }
      return new PowerEquation(side, other, this.xFirst);
    } catch (err) {
      if (err instanceof TooBig) return this.refused("too_big");
      throw err;
    }
  }

  isSolved() { return this.side.isX(); }

  toTokens() {
    const sides = [this.side.toTokens(), this.other.toTokens()];
    if (!this.xFirst) sides.reverse();
    return [...sides[0], { t: "op", s: "=" }, ...sides[1]];
  }

  toString() { return tokensToString(this.toTokens()); }
}

/** formula su una riga, per i test e per il debug */
export function tokensToString(tokens) {
  if (typeof tokens === "string") return tokens;
  return tokens.map((t) => {
    if (t.t === "op") return ` ${t.s} `;
    if (t.t === "pm") return "±";
    if (t.t === "sup") return `^${t.s}`;
    if (t.t === "frac") return `[${tokensToString(t.num)}]/[${tokensToString(t.den)}]`;
    if (t.t === "root") return `${t.index}√{${tokensToString(t.body)}}`;
    return t.s;
  }).join("");
}

// --- generazione ---

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

// esponente (o indice) -> soluzione (o radice) piu' grande, per tenere i numeri leggibili.
// 4 e 6 si fanno in due colpi: 2 e 2, 2 e 3
const MAX_BASE = { 2: 12, 3: 6, 4: 4, 5: 3, 6: 2 };
const MAX_BASE_LINEAR = { 2: 6, 3: 4, 4: 3, 5: 2, 6: 2 };  // con coefficiente e termine noto
// indice della radice e potenza sotto: √(x³), ³√(x²)
const MIXED = [[2, 3], [3, 2]];

/** i quattro tipi di equazione del livello di prova, uno per nemico */
export const POWER_KINDS = ["power", "root", "powerLinear", "rootLinear"];

function coreEquation(kind) {
  const linear = kind.endsWith("Linear");
  const max = linear ? MAX_BASE_LINEAR : MAX_BASE;
  const n = Number(pick(["2", "2", "3", "3", "4", "5", "6"]));
  if (kind.startsWith("power")) {
    if (!linear && Math.random() < 0.15) {       // non quadrato perfetto: x = ±√7
      return { e: new Frac(n === 3 ? 3 : 2), value: new Frac(pick([2, 3, 5, 6, 7, 10])) };
    }
    const s = between(2, max[n]) * (n % 2 && Math.random() < 0.3 ? -1 : 1);
    return { e: new Frac(n), value: new Frac(s ** n) };
  }
  if (!linear && Math.random() < 0.25) {         // √(x³) = 8, ³√(x²) = 4
    const [q, p] = pick(MIXED);
    return { e: new Frac(p, q), value: new Frac(between(2, 3) ** p) };
  }
  const r = between(2, max[n]) * (n % 2 && Math.random() < 0.3 ? -1 : 1);
  return { e: new Frac(1, n), value: new Frac(r) };
}

// niente coefficienti negativi: coi proiettili 1 2 3 5 il meno davanti alla x non si toglie
const COEFFICIENTS = [new Frac(2), new Frac(2), new Frac(3), new Frac(5), new Frac(1, 2), new Frac(1, 3)];

export function generatePowers(kind) {
  let { e, value } = coreEquation(kind);
  let k = ONE;
  let d = ZERO;
  if (kind.endsWith("Linear")) {
    k = pick(COEFFICIENTS);
    while (!value.mul(k).isInteger()) ({ e, value } = coreEquation(kind)); // x²/2 = 8, non 9/2
    d = new Frac(between(1, 8) * pick([1, -1]));
  }
  return new PowerEquation(PowSide.make(k, "x", e, d), PowSide.number(value.mul(k).add(d)), Math.random() < 0.7);
}

// --- ondate di scheletri (PowersTowerScene.js; le ondate stanno in config/powersTower.js) ---

/** equazione su misura: k·x^(p/q) + d = numero. spec: { p, q } esponente (q = indice della
 *  radice), s: [min, max] soluzione (o sua radice q-esima), neg: soluzione negativa,
 *  a: numeri possibili sommati alla x dentro la parentesi, (x + a)²;
 *  k: coefficienti possibili (2, oppure [1, 2] = un mezzo), d: termini noti possibili */
export function makePowers({ p = 1, q = 1, s, neg = false, a = [0], k = [1], d = [0] }) {
  const coef = new Frac(...[pick(k)].flat());
  let r;
  let value;
  do {
    r = between(...s) * (neg ? -1 : 1);
    value = new Frac(r ** p).mul(coef);   // x = r^q, quindi x^(p/q) = r^p
  } while (!value.isInteger());
  const known = new Frac(pick(d));
  const inside = new Frac(pick(a));
  const inner = inside.isZero() ? "x" : PowSide.make(ONE, "x", ONE, inside);
  return new PowerEquation(PowSide.make(coef, inner, new Frac(p, q), known), PowSide.number(value.add(known)));
}

/** prossimo colpo della soluzione "a ritroso": via il termine noto, poi il coefficiente, poi
 *  la radice (potenza), poi la potenza (radice). Serve ai test e alle partite simulate */
export function nextShot({ side: { k, e, d } }) {
  if (!d.isZero()) return [d.sign() > 0 ? Op.SUB : Op.ADD, Math.abs(d.num)];
  if (k.num !== 1) return [Op.DIV, k.num];
  if (k.den !== 1) return [Op.MUL, k.den];
  if (e.den > 1) return [Op.POW, e.den];
  return [Op.ROOT, PRIMES.find((n) => e.num % n === 0)];
}
