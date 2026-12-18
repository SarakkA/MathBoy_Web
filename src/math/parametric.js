// Modalita' Parametrico sul web: equazioni di primo grado in x con i parametri a e b.
// Come nel desktop (enemy_parametric.py) nascono da una catena di mosse, ognuna annullabile
// con UN colpo delle munizioni [a, b, -1, 2]; solo web ci sono in piu':
//
//   parentesi   2(x + b) = 1     (x + a)/b = 2     a(x + 1) + b = 0
//   quadrati    a²x = b          a²(x + 1) = 3     ax + a² = b     x/b² = 1
//
// Il lato con la x e' k·(dentro) + d, con k monomio e d somma di termini in a e b.
// Come in Q[x] (paren.js) il colpo non entra mai nelle parentesi: + e - cambiano solo d,
// × e ÷ cambiano k e d. Le parentesi si sciolgono quando k torna 1, cioe' dividendo (o
// moltiplicando) per il fattore giusto. Un quadrato va via con due ÷: niente radici.
import { Op } from "../config/settings.js";
import { Rat, text, monoTokens, sumTokens, ratParts, ratTokens, tokensToString } from "./symbolic.js";

const ONE = Rat.of(1);
const ZERO = Rat.of(0);

/** lato con la x: k·(inner) + d, oppure k·x + d se inner e' null */
export class XSide {
  static make(k, inner, d) {
    if (inner && k.isOne()) return XSide.make(inner.k, inner.inner, inner.d.plus(d)); // via le parentesi
    if (inner && inner.d.isZero()) return XSide.make(k.times(inner.k), inner.inner, d); // 2(ax) = 2ax
    return new XSide(k, inner, d);
  }

  static x() { return new XSide(ONE, null, ZERO); }

  constructor(k, inner, d) {
    this.k = k;
    this.inner = inner;
    this.d = d;
  }

  apply(op, v) {
    if (op === Op.ADD || op === Op.SUB) return XSide.make(this.k, this.inner, this.d.apply(op, v));
    return XSide.make(this.k.apply(op, v), this.inner, this.d.apply(op, v));
  }

  /** mette tra parentesi quello che c'e' e moltiplica (op ×) o divide (op ÷) per v */
  wrap(op, v) {
    return XSide.make(ONE.apply(op, v), this, ZERO);
  }

  isX() { return !this.inner && this.k.isOne() && this.d.isZero(); }

  /** parentesi una dentro l'altra */
  get depth() { return this.inner ? 1 + this.inner.depth : 0; }

  toTokens() {
    return sumTokens([this.headPart(), ...ratParts(this.d)]);
  }

  /** k·(inner): a²x · 2(x + b) · (x + 1)/a impilata · 2(x + 1)/a impilata */
  headPart() {
    const [[e, c]] = [...this.k.num].map(([key, coef]) => [key.split(",").map(Number), coef]);
    const { den } = this.k;
    const p = Math.abs(c.num);
    const up = [...(p === 1 ? [] : [text(String(p))]), ...monoTokens(e)];
    const down = [...(den.c === 1 ? [] : [text(String(den.c))]), ...monoTokens(den.e)];
    const inside = this.inner ? this.inner.toTokens() : [text("x")];
    // sopra la barra, da sole, le parentesi non servono
    const bare = !this.inner || (down.length > 0 && up.length === 0);
    const num = [...up, ...(bare ? inside : [text("("), ...inside, text(")")])];
    return [c.sign() < 0, down.length ? [{ t: "frac", num, den: down }] : num];
  }
}

/** equazione del nemico: un lato con la x (XSide), l'altro solo con a, b e numeri (Rat) */
export class ParametricEquation {
  /** xFirst: la x sta a sinistra dell'uguale */
  constructor(side, other, xFirst = true) {
    this.side = side;
    this.other = other;
    this.xFirst = xFirst;
  }

  /** il colpo agisce su entrambi i lati */
  apply(op, value) {
    return new ParametricEquation(this.side.apply(op, value), this.other.apply(op, value), this.xFirst);
  }

  isSolved() { return this.side.isX(); }

  toTokens() {
    const sides = [this.side.toTokens(), ratTokens(this.other)];
    if (!this.xFirst) sides.reverse();
    return [...sides[0], { t: "op", s: "=" }, ...sides[1]];
  }

  toString() { return tokensToString(this.toTokens()); }
}

// --- generazione: mosse [operazione, valore] applicate a x ---

const LETTERS = ["a", "b"];
const FACTORS = [2, -1, ...LETTERS];
const INVERSE = { [Op.ADD]: Op.SUB, [Op.SUB]: Op.ADD, [Op.MUL]: Op.DIV, [Op.DIV]: Op.MUL };
const isTerm = ([op]) => op === Op.ADD || op === Op.SUB;
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** mosse ancora ammesse: nessuna coppia deve fondersi in un colpo solo o annullarsi. Una
 *  lettera puo' tornare come fattore una seconda volta, nello stesso verso: e' il quadrato */
function candidates(chain) {
  const terms = chain.filter(isTerm).map(([, v]) => v);
  const out = [];
  for (const v of LETTERS) if (!terms.includes(v)) out.push([Op.ADD, v], [Op.SUB, v]);
  if (!terms.some((v) => typeof v === "number")) {
    for (const op of [Op.ADD, Op.SUB]) out.push([op, 1], [op, 2]);
  }
  for (const v of FACTORS) {
    const used = chain.filter((m) => !isTerm(m) && m[1] === v);
    if (used.length === 0) {
      out.push([Op.MUL, v]);
      if (v !== -1) out.push([Op.DIV, v]);
    } else if (used.length === 1 && LETTERS.includes(v) && !hasSquare(chain)) {
      out.push([used[0][0], v]);
    }
  }
  return out;
}

const hasSquare = (chain) => LETTERS.some((l) => chain.filter((m) => !isTerm(m) && m[1] === l).length > 1);

function build(chain) {
  return chain.reduce((s, [op, v]) => (op === Op.ADD || op === Op.SUB ? s.apply(op, v) : s.wrap(op, v)), XSide.x());
}

function randomChain(level) {
  const chain = [];
  while (chain.length < level) chain.push(pick(candidates(chain)));
  return chain;
}

// quadrato nel termine noto, gia' "moltiplicato dentro": dividendo si semplifica tutto insieme
//   ax + a² -> x + a        a²x + ab -> ax + b
// first: mosse dentro, then: fattore che moltiplica anche il termine noto
const squareTermChain = (level) => {
  const l = pick(LETTERS);
  const other = l === "a" ? "b" : "a";
  const sign = pick([Op.ADD, Op.SUB]);
  if (level === 2) return [[sign, l], [Op.MUL, l]];
  return pick([
    [[Op.MUL, l], [sign, other], [Op.MUL, l]],           // a²x + ab
    [[Op.MUL, l], [sign, pick([1, 2])], [Op.MUL, l]],    // a²x + a
    [[pick([Op.MUL, Op.DIV]), 2], [sign, l], [Op.MUL, l]], // 2ax + a², ax/2 + a²
  ]);
};

// lato senza x: piccolo e leggibile, indipendente dalla catena (RHS_POOL del desktop)
const rat = (...terms) => terms.reduce((r, t) => r.plus(t), ZERO);
const A = Rat.of("a");
const B = Rat.of("b");
const OTHER_POOL = [
  ZERO, ONE, Rat.of(2), Rat.of(-1), Rat.of(3), A, B, rat(A, B), rat(A, B.mul(-1)), A.mul(2), B.mul(2),
  rat(A, ONE), rat(B, Rat.of(-1)), A.mul("b"),
];
const SQUARES_POOL = [A.mul("a"), B.mul("b")];

const PAREN_SHARE = 0.45;  // dal livello 2: equazioni con le parentesi...
const SQUARE_SHARE = 0.35; // ...e con un quadrato; il resto e' a caso (puo' averli lo stesso)

// (x + b)/2 non basta: le parentesi si devono vedere, come in 2(x + b)
const showsParen = (side) => tokensToString(side.toTokens()).includes("(");

/** equazione di `level` mosse: si risolve annullandole dall'ultima, un colpo ciascuna */
export function generateParametric(level) {
  const r = level < 2 ? 1 : Math.random();
  const wantParen = r < PAREN_SHARE;
  const wantSquare = !wantParen && r < PAREN_SHARE + SQUARE_SHARE;
  let chain;
  let side;
  if (wantSquare && level <= 3 && Math.random() < 0.4) {
    chain = squareTermChain(level);
    side = chain.reduce((s, [op, v]) => s.apply(op, v), XSide.x()); // apply: senza parentesi
  } else {
    do {
      chain = randomChain(level);
      side = build(chain);
      // al massimo una coppia di parentesi, o non si legge piu'
    } while (side.depth > 1 || (wantParen && !showsParen(side)) || (wantSquare && !hasSquare(chain)));
  }
  const other = pick(wantSquare ? [...OTHER_POOL, ...SQUARES_POOL, ...SQUARES_POOL] : OTHER_POOL);
  const eq = new ParametricEquation(side, other, Math.random() < 0.5);
  eq.solution = [...chain].reverse().map(([op, v]) => [INVERSE[op], v]); // per i test
  return eq;
}
