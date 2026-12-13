// Colpi minimi teorici per risolvere un nemico, dati i proiettili posseduti
// (src/utils/bullet_cost.py del gioco desktop, stessa logica). Serve alla precisione
// di fine mondo: colpi minimi / colpi sparati.
//
// - addCost    = colpi per togliere un termine noto intero con + e -
// - mulCost    = colpi per eliminare un fattore con × e ÷
// - linearCost / numberCost = minimo tra le strategie sensate (sottrai poi dividi,
//   dividi prima con controlli gcd, porta a interi col denominatore, ...)
//
// Se un nemico non e' risolvibile con i proiettili attuali (es. 5x prima di aprire il
// baule col 5) il costo si calcola col loadout pieno della storia: mai eccezioni.
// tests/bulletCost.mjs lo confronta con il Python.
import Frac from "./fraction.js";
import { Linear, Equation } from "./linear.js";
import { Paren } from "./paren.js";

const FALLBACK_VALUES = [1, 2, 3, 5]; // loadout pieno della storia (bauli inclusi)

const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
const floorDiv = (a, b) => Math.floor(a / b);
const mod = (a, b) => ((a % b) + b) % b; // resto con il segno del divisore, come in Python

/** solo proiettili interi positivi, ordinati e senza doppioni (nel Parametrico ci sono "a" e "b") */
function cleanValues(values) {
  const out = new Set();
  for (const v of values || []) if (Number.isInteger(v) && v > 0) out.add(v);
  return [...out].sort((a, b) => a - b);
}

// memo per funzione: chiave = argomenti + proiettili
const memo = new Map();
function cached(name, args, vals, fn) {
  const key = `${name}|${args.join(",")}|${vals.join(",")}`;
  if (memo.has(key)) return memo.get(key);
  const v = fn();
  memo.set(key, v);
  return v;
}

/** BFS sugli interi: minimo numero di colpi (+v o -v) per totalizzare c (c >= 0) */
function addCost(c, vals) {
  if (c === 0) return 0;
  if (!vals.length) return null;
  return cached("add", [c], vals, () => {
    const limit = c + 2 * Math.max(...vals);
    const seen = new Uint8Array(limit + 1);
    seen[0] = 1;
    let frontier = [0];
    let depth = 0;
    while (frontier.length) {
      depth++;
      const next = [];
      for (const n of frontier) {
        for (const v of vals) {
          for (const m of [n + v, Math.abs(n - v)]) { // i negativi sono simmetrici
            if (m <= limit && !seen[m]) {
              if (m === c) return depth;
              seen[m] = 1;
              next.push(m);
            }
          }
        }
      }
      frontier = next;
    }
    return null;
  });
}

/** colpi per eliminare il fattore m: somma degli esponenti dei proiettili nella
 *  fattorizzazione (null se resta un fattore non eliminabile, es. 7) */
function mulCost(m, vals) {
  if (m === 1) return 0;
  return cached("mul", [m], vals, () => {
    let count = 0;
    for (const v of vals.filter((x) => x > 1).sort((a, b) => b - a)) {
      while (m % v === 0) { m /= v; count++; }
    }
    return m === 1 ? count : null;
  });
}

/** a·x + b -> x con a, b interi (a > 0, b >= 0): o tolgo subito b e divido per a,
 *  oppure porto b al multiplo piu' vicino di un proiettile che divide a, divido e proseguo */
function intLinear(a, b, vals) {
  return cached("il", [a, b], vals, () => {
    const ab = addCost(Math.abs(b), vals);
    const ma = mulCost(a, vals);
    let best = ab !== null && ma !== null ? ab + ma : null;
    for (const v of vals) {
      if (v <= 1 || a % v !== 0) continue;
      const rem = mod(b, v);
      for (const adj of [rem, rem - v]) { // tolgo rem, oppure aggiungo v - rem
        const aa = addCost(Math.abs(adj), vals);
        const sub = intLinear(a / v, floorDiv(b - adj, v), vals);
        if (aa === null || sub === null) continue;
        const cand = aa + 1 + sub;
        if (best === null || cand < best) best = cand;
      }
    }
    return best;
  });
}

/** (p/q)·x + r/s -> x, con p, q, s > 0 */
function linear(p, q, r, s, vals) {
  return cached("lin", [p, q, r, s], vals, () => {
    const cands = [];

    // A) porto tutto a interi moltiplicando per mcm(q, s)
    const M = (q * s) / gcd(q, s);
    const mM = mulCost(M, vals);
    if (mM !== null) {
      const il = intLinear(p * (M / q), Math.abs(r) * (M / s), vals);
      if (il !== null) cands.push(mM + il);
    }

    // B) moltiplico per s, tolgo r, poi elimino il coefficiente p·s/q
    const ms = mulCost(s, vals);
    if (ms !== null) {
      const c2 = new Frac(p * s, q);
      const mn = mulCost(c2.num, vals);
      const md = mulCost(c2.den, vals);
      const ar = addCost(Math.abs(r), vals);
      if (mn !== null && md !== null && ar !== null) cands.push(ms + ar + mn + md);
    }

    // C) moltiplico solo per q, se il termine noto resta intero
    if ((r * q) % s === 0) {
      const mq = mulCost(q, vals);
      if (mq !== null) {
        const il = intLinear(p, Math.abs((r * q) / s), vals);
        if (il !== null) cands.push(mq + il);
      }
    }

    // D) divido per un fattore comune tra numeratore del coefficiente e termine noto
    //    (es. (3/5)x - 9 -> /3, -3, x5) e proseguo
    for (const v of vals) {
      if (v <= 1 || p % v !== 0 || r % v !== 0) continue;
      const sub = linear(p / v, q, r / v, s, vals);
      if (sub !== null) cands.push(1 + sub);
    }

    return cands.length ? Math.min(...cands) : null;
  });
}

/** costante intera n -> 0 (n >= 0): o la tolgo a colpi di +/-, oppure la porto al
 *  multiplo piu' vicino di un proiettile e divido */
function constInt(n, vals) {
  if (n === 0) return 0;
  return cached("ci", [n], vals, () => {
    let best = addCost(n, vals);
    for (const v of vals) {
      if (v <= 1 || v > n) continue;
      const rem = n % v;
      for (const adj of [rem, rem - v]) {
        const n2 = (n - adj) / v;
        if (n2 <= 0 || n2 >= n) continue;
        const aa = addCost(Math.abs(adj), vals);
        const sub = constInt(n2, vals);
        if (aa === null || sub === null) continue;
        const cand = aa + 1 + sub;
        if (best === null || cand < best) best = cand;
      }
    }
    return best;
  });
}

/** costante n/s -> 0 (n >= 0, s > 0) */
function number(n, s, vals) {
  if (s === 1) return constInt(n, vals);
  return cached("num", [n, s], vals, () => {
    const cands = [];
    const ms = mulCost(s, vals);
    if (ms !== null) {
      // k = interi tolti prima di moltiplicare per s (0, o la parte intera per difetto/eccesso)
      for (const k of new Set([0, floorDiv(n, s), -floorDiv(-n, s)])) {
        const ak = addCost(k, vals);
        const ci = constInt(Math.abs(n - k * s), vals);
        if (ak !== null && ci !== null) cands.push(ak + ms + ci);
      }
    }
    return cands.length ? Math.min(...cands) : null;
  });
}

// --- API ---

/** colpi minimi per portare coeff·x + c a x (vale anche per le equazioni: l'altro lato segue) */
export function linearCost(coeff, c, values) {
  coeff = Frac.from(coeff);
  c = Frac.from(c);
  if (coeff.isZero()) return numberCost(c, values);
  coeff = coeff.abs(); // coefficiente negativo: non generato nella storia, stima col valore assoluto
  const own = cleanValues(values);
  const vals = own.length ? own : FALLBACK_VALUES;
  let got = linear(coeff.num, coeff.den, c.num, c.den, vals);
  if (got === null && vals !== FALLBACK_VALUES) got = linear(coeff.num, coeff.den, c.num, c.den, FALLBACK_VALUES);
  return got ?? 1;
}

/** colpi minimi per azzerare un nemico-numero */
export function numberCost(value, values) {
  value = Frac.from(value);
  const own = cleanValues(values);
  const vals = own.length ? own : FALLBACK_VALUES;
  let got = number(Math.abs(value.num), value.den, vals);
  if (got === null && vals !== FALLBACK_VALUES) got = number(Math.abs(value.num), value.den, FALLBACK_VALUES);
  return got ?? 1;
}

/** colpi minimi per la formula iniziale di un nemico (required_now dei nemici desktop);
 *  0 per le formule che non sono numeri, polinomi o equazioni di primo grado */
export function requiredShots(expr, values) {
  if (expr instanceof Frac) return numberCost(expr, values);
  if (expr instanceof Linear) return linearCost(expr.a, expr.b, values);
  // parentesi (Q[x] web): i colpi la trasformano come il polinomio espanso
  if (expr instanceof Paren) return requiredShots(expr.expanded(), values);
  if (expr instanceof Equation) {
    const { lhs, rhs } = expr;
    if (!lhs.a.isZero() && !rhs.a.isZero() && lhs.a.isInteger() && rhs.a.isInteger()) {
      // x da tutte e due le parti (boss): un colpo ±x per ogni x da portare via. Coi
      // proiettili positivi il segno di (sinistra - destra) non cambia mai: la x resta dove
      // il coefficiente e' maggiore, si toglie dall'altro lato. Poi quel lato, (a1 - a2)·x + b,
      // va portato a x: conta il SUO termine noto, perche' ogni colpo va su tutti e due i lati
      const diff = lhs.a.sub(rhs.a);
      const [xSide, other] = diff.sign() > 0 ? [lhs, rhs] : [rhs, lhs];
      return Math.abs(other.a.num) + linearCost(diff.abs(), xSide.b, values);
    }
    const side = lhs.a.isZero() ? rhs : lhs; // il lato con la x
    return linearCost(side.a, side.b, values);
  }
  return 0;
}
