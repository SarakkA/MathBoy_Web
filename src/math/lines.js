// Modalita' di prova "Geometria" (solo web): rette in forma implicita da portare a y = mx + q.
//
//   2x - y + 3 = 0      x + 2y = 4      3y - 9 = 0
//
// I conti sono quelli dei Sistemi (EqXY, systemXY.js), coi proiettili 1 2 3 5 x y: i termini si
// spostano con + e -, il coefficiente della y se ne va con ÷. Risolta quando da una parte c'e'
// solo y e dall'altra la y non c'e'. Niente rette verticali: non hanno ne' m ne' q.
import { EqXY, LinXY } from "./systemXY.js";
import Frac from "./fraction.js";

export class LineEquation {
  constructor(eq) { this.eq = eq; }

  apply(op, value) { return new LineEquation(this.eq.apply(op, value)); }

  /** non basta eq.isolated(): di y = x direbbe che e' isolata la x */
  isSolved() {
    const { lhs, rhs } = this.eq;
    return (lhs.isVar("y") && !rhs.has("y")) || (rhs.isVar("y") && !lhs.has("y"));
  }

  /** { m, q } come frazioni, anche prima che sia risolta */
  line() {
    const net = this.eq.netLin();          // a·x + b·y + c = 0
    return { m: net.a.div(net.b).neg(), q: net.c.div(net.b).neg() };
  }

  toTokens() { return this.eq.toTokens(); }
  toString() { return String(this.eq); }
}

/** colpi per togliere n con i proiettili 1 2 3 5 */
function numberShots(n) {
  let best = [0];
  for (let i = 1; i <= n; i++) best[i] = 1 + Math.min(...[1, 2, 3, 5].filter((v) => v <= i).map((v) => best[i - v]));
  return best[n];
}

/** colpi per risolvere a·x + b·y + c = 0 dalla strada diretta: con b negativo si porta la y di
 *  la', altrimenti si spostano x e numero; poi ÷ */
export function lineShots(a, b, c) {
  const divide = Math.abs(b) > 1 ? 1 : 0;
  if (b < 0) return -b + divide;
  return Math.abs(a) + numberShots(Math.abs(c)) + divide;
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const shuffle = (list) => list.map((v) => [Math.random(), v]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);

const MAX_Q = 6;
const MAX_SHOTS = 6;
// pendenze di una partita, una a testa: orizzontale, intere, frazioni
const SLOPES = [[0, 1], [1, 1], [-1, 1], [2, 1], [-2, 1], [1, 2], [-1, 2]];
const EXTRA_SLOPES = [[3, 1], [-3, 1], [1, 3], [-1, 3]];

function generateLine([p, r]) {
  for (;;) {
    const q = Math.floor(Math.random() * (2 * MAX_Q + 1)) - MAX_Q;
    // y = (p/r)x + q moltiplicata per b, che e' ±r o (se r = 1) anche ±2, ±3
    const b = pick([1, -1]) * (r > 1 ? r : pick([1, 1, 1, 2, 3]));
    const a = (-p * b) / r;
    const c = -q * b;
    if (Math.abs(a) > 4 || lineShots(a, b, c) > MAX_SHOTS) continue;
    // di solito "= 0", a volte col termine noto gia' a destra
    const eq = c !== 0 && b > 0 && Math.random() < 0.3
      ? new EqXY(new LinXY(a, b, 0), -c)
      : new EqXY(new LinXY(a, b, c), 0);
    const line = new LineEquation(eq);
    if (!line.isSolved()) return line;
  }
}

/** n rette con pendenze tutte diverse (finche' bastano), in ordine casuale */
export function generateLines(n) {
  const slopes = [...shuffle(SLOPES), ...shuffle(EXTRA_SLOPES)];
  return shuffle(Array.from({ length: n }, (_, i) => generateLine(slopes[i % slopes.length])));
}

/** tratto di retta dentro il quadrato [-size, size]: [[x1, y1], [x2, y2]], o null se e' fuori */
export function clipLine(m, q, size) {
  let [x1, x2] = [-size, size];
  if (m !== 0) {
    const hits = [(-size - q) / m, (size - q) / m].sort((a, b) => a - b);
    x1 = Math.max(x1, hits[0]);
    x2 = Math.min(x2, hits[1]);
  } else if (Math.abs(q) > size) return null;
  return x1 < x2 ? [[x1, m * x1 + q], [x2, m * x2 + q]] : null;
}

/** distanza del punto (x, y) dalla retta */
export function lineDistance(m, q, x, y) {
  return Math.abs(m * x - y + q) / Math.hypot(m, 1);
}

export const toNumber = (f) => Frac.from(f).num / Frac.from(f).den;
