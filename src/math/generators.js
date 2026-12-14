// Generazione delle formule dei nemici, per tipo e livello, con le stesse regole casuali
// del gioco desktop:
//   number    enemy_number.py   generate_equation   (mondi Z e Q)       -> Frac
//   poly      enemy_poly.py     generate_equation   (mondo Z[x])        -> Linear
//             Q[x] (livelli 4-6) e' solo web, vedi qxPoly             -> Linear, Paren
//   equation  enemy_equation2.py generate_equation  (mondo Eqz)          -> Equation
import Frac from "./fraction.js";
import { Linear, Equation } from "./linear.js";
import { Paren } from "./paren.js";
import { requiredShots } from "./bulletCost.js";

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (a, b) => a + Math.floor(Math.random() * (b - a + 1)); // a..b inclusi
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i); // [a, b)

/** coeff_symmetric(a, b): da -b a -a-1 e da a+1 a b */
const coeffSymmetric = (a, b) => [...range(-b, -a), ...range(a + 1, b + 1)];

// secondi tra la soluzione e la sparizione del nemico
const SOLVE_DELAY = { number: 1, poly: 2, equation: 2 };

/** { expr, solveDelay } per una stanza (config/worlds.js: room.enemy).
 *  paren (solo equazioni, solo web): probabilita' di un'equazione con le parentesi */
export function generateEnemy({ kind, level, paren = 0 }) {
  if (kind === "equation" && Math.random() < paren) return { expr: parenEquation(), solveDelay: SOLVE_DELAY.equation };
  const make = { number: numberLevel, poly: polyLevel, equation: equationLevel }[kind];
  return { expr: make(level), solveDelay: SOLVE_DELAY[kind] };
}

// --- numeri: mondi Z e Q (enemy_number.py) ---

const LEVEL_3_VALUES = [-20, -18, -17, -16, -14, -12, -10, 10, 12, 14, 16, 17, 18, 20];
const LEVEL_6_VALUES = [50, 81, 120, 144, 128, 1000, -50, -81, -120, -144, -128, -1000];
/** frazione "tipo livello 5": n/d con n in {5,7,11} e d in {2,3,4,6,9} */
const level5Fraction = () => new Frac(pick([5, 7, 11]), pick([2, 3, 4, 6, 9]));

function numberLevel(level) {
  switch (level) {
    case 1: return new Frac(between(1, 9));                       // armi [-], proiettili [1]
    case 2: return new Frac(pick(coeffSymmetric(0, 10)));          // armi [+, -], proiettili [1]
    case 3: return new Frac(pick(LEVEL_3_VALUES));                 // armi [+, -], proiettili [1, 2]
    case 4:                                                        // armi [+, -, x], proiettili [1, 2]
      if (Math.random() < 0.4) return new Frac(pick([1, 3, 5, 7, 9]), 2);
      return new Frac(pick(coeffSymmetric(0, 10)));
    case 5:                                                        // armi [+, -, x], proiettili [1, 2, 3]
      if (Math.random() < 0.6) return level5Fraction();
      return new Frac(pick(coeffSymmetric(10, 20)));
    case 6:                                                        // armi [+, -, x, /], proiettili [1, 2, 3]
      if (Math.random() < 0.4) return level5Fraction();
      return new Frac(pick(LEVEL_6_VALUES));
    default: return new Frac(42);
  }
}

// --- polinomi di primo grado: mondi Z[x] (livelli 1-3, enemy_poly.py) e Q[x] (livelli 4-6) ---

const xPlus = (b) => new Linear(1, b);
const randomXPlusA = () => xPlus(between(1, 9) * pick([1, -1]));

function polyLevel(level) {
  switch (level) {
    case 1: // x ± a
      return xPlus(pick([1, 2, 3, 4, 5, 6, -1, -2, -3, -4, -5, -6]));
    case 2: // 30% x ± a, altrimenti b·x
      if (Math.random() < 0.3) return randomXPlusA();
      return new Linear(pick([2, 5]), 0);
    case 3: // 50% x ± a, altrimenti a·x + b
      if (Math.random() < 0.5) return randomXPlusA();
      return new Linear(pick([2, 3, 4, 5, 6, 8, 9, 10, 12]), pick(coeffSymmetric(3, 10)));
    case 4:
    case 5:
    case 6:
      return qxPoly(QX_LEVELS[level]);
    default: return Linear.x().add(42);
  }
}

// --- Q[x], solo web: le formule non sono piu' quelle del desktop. Ogni stanza ha una
// finestra di colpi minimi (coi proiettili del mondo, 1 2 3 5): si estrae una famiglia, si
// genera e si riprova finche' i colpi non ci stanno. Cosi' niente x + 1/8 (7 colpi) nella
// prima stanza. Arrivano anche le parentesi (src/math/paren.js): 2(x + 1), (x - 3)/2 ...
// tests/qx.mjs controlla le finestre con una ricerca in ampiezza.

export const QX_VALUES = [1, 2, 3, 5];

const signed = (list) => pick(list) * pick([1, -1]);
const QX_FAMILIES = {
  xOver: () => new Linear(new Frac(1, pick([2, 3, 4, 5, 6, 9, 10])), 0),              // x/a
  xPlusInverse: () => xPlus(new Frac(pick([1, -1]), pick([2, 3, 5]))),                // x ± 1/a
  fracX: () => new Linear(new Frac(pick([1, 2, 3, 4, 5]), pick([2, 3, 5, 6])), signed([1, 2, 3, 4, 5, 6])), // (b/a)x + c
  intXFrac: () => new Linear(pick([2, 3, 4, 5, 6]), new Frac(signed([1, 2, 3, 5, 7]), pick([2, 3, 5]))),   // a·x + c/b
  fracXFrac: () => new Linear(new Frac(pick([1, 2, 3, 4, 5]), pick([2, 3, 5])), new Frac(signed([1, 2, 4, 5, 7]), pick([2, 3, 4, 6]))),
  // parentesi: a(x ± c) e (x ± c)/a, poi con un numero fuori, poi con (b/a) davanti
  paren: () => Paren.make(pick([2, 3, 5]), signed([1, 2, 3, 4, 5])),
  parenOver: () => Paren.make(new Frac(1, pick([2, 3, 5])), signed([1, 2, 3, 4, 5])),
  parenBig: () => Paren.make(pick([2, 3, 4, 5, 6, 10]), signed([1, 2, 3, 4, 5, 6])),
  parenOverBig: () => Paren.make(new Frac(1, pick([2, 3, 4, 5, 6])), signed([1, 2, 3, 4, 5, 6])),
  parenPlus: () => Paren.make(pick([2, 3, 4, 5]), signed([1, 2, 3, 4, 5]), signed([1, 2, 3, 4, 5, 6])),
  parenOverPlus: () => Paren.make(new Frac(1, pick([2, 3, 4, 5])), signed([1, 2, 3, 4, 5]), signed([1, 2, 3, 4, 5])),
  parenFrac: () => Paren.make(new Frac(pick([2, 3, 4, 5]), pick([2, 3, 5])), signed([1, 2, 3, 4, 5]), pick([0, 0, signed([1, 2, 3, 4])])),
};

/** stanze di Q[x]: colpi minimi ammessi e famiglie con il loro peso */
export const QX_LEVELS = {
  4: { shots: [1, 3], families: { xOver: 3, xPlusInverse: 2, paren: 3, parenOver: 2 } },
  5: { shots: [2, 4], families: { fracX: 3, intXFrac: 3, parenBig: 1, parenOverBig: 1, parenPlus: 1, parenOverPlus: 1 } },
  6: { shots: [3, 5], families: { fracX: 1, intXFrac: 2, fracXFrac: 2, parenPlus: 2, parenOverPlus: 2, parenFrac: 2 } },
};

function pickWeighted(weights) {
  const entries = Object.entries(weights);
  let r = Math.random() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [key, w] of entries) if ((r -= w) < 0) return key;
  return entries[entries.length - 1][0];
}

function qxPoly({ shots: [lo, hi], families }) {
  let expr;
  for (let i = 0; i < 100; i++) {
    expr = QX_FAMILIES[pickWeighted(families)]();
    const k = requiredShots(expr, QX_VALUES);
    if (k >= lo && k <= hi) return expr;
  }
  return expr;
}

// --- equazioni di primo grado: mondo Eqz (enemy_equation2.py) ---

function equationLevel(level) {
  switch (level) {
    case 1: // x + a = 0
      return new Equation(xPlus(pick(coeffSymmetric(1, 10))), 0);
    case 2: {
      if (Math.random() < 0.5) return new Equation(xPlus(pick(coeffSymmetric(10, 20))), 0); // x ± a = 0
      const a = pick([2, 3, 4, 5, 6, 9, 10]);
      if (Math.random() < 0.5) return new Equation(new Linear(a, 0), 0); // a·x = 0
      return new Equation(new Linear(new Frac(1, a), 0), 0);             // x/a = 0
    }
    case 3: {
      const a = pick([1, 2, 3, 4, 5, 6, 8, 9, 10]);
      const b = pick(coeffSymmetric(0, 20));
      if (Math.random() < 0.5) return new Equation(new Linear(a, b), 0); // a·x + b = 0
      return new Equation(new Linear(new Frac(1, a), b), 0);             // x/a + b = 0
    }
    default: return new Equation(Linear.x(), 0);
  }
}

/** Eqz stanza 3, solo web: equazioni con le parentesi e soluzione intera.
 *    k(x ± c) = k·r   prima ÷k (le parentesi spariscono), poi ∓c: 2(x + 1) = 6
 *    (x ± c)/k = r    prima ×k, poi ∓c:                           (x - 3)/2 = 4 */
export function parenEquation() {
  const c = pick(coeffSymmetric(0, 6));
  if (Math.random() < 0.5) {
    const k = pick([2, 3, 4, 5]);
    return new Equation(Paren.make(k, c), k * pick(range(-5, 6)));
  }
  return new Equation(Paren.make(new Frac(1, pick([2, 3, 5])), c), pick(range(-6, 7)));
}

// --- Allenamento (modalita' solo web): ogni postazione ha la sua difficolta', cosi' appena
// si entra in una zona ci sono gia' nemici facili, medi e con le frazioni. Proiettili 1 2 3 5.

/** difficolta' delle postazioni dei numeri (una per postazione, l'ultima "mix" pesca a caso) */
export const TRAINING_NUMBER_TIERS = ["int", "smallFrac", "big", "frac", "mix"];

export function trainingNumber(tier) {
  switch (tier) {
    case "int":                                   // ±1..10
      return new Frac(pick(coeffSymmetric(0, 10)));
    case "smallFrac": {                           // ±1/2, ±5/3, ±4/5 ...
      const d = pick([2, 3, 5]);
      let n;
      do n = between(1, 2 * d - 1); while (n % d === 0);
      return new Frac(n * pick([1, -1]), d);
    }
    case "big":                                   // ±10..20, a volte ±50, ±81, ±120 ...
      if (Math.random() < 0.35) return new Frac(pick(LEVEL_6_VALUES));
      return new Frac(pick(coeffSymmetric(9, 20)));
    case "frac":                                  // ±7/6, ±11/9, ±5/4 ...
      return level5Fraction().mul(pick([1, -1]));
    default:
      return trainingNumber(pick(TRAINING_NUMBER_TIERS.slice(0, -1)));
  }
}

/** difficolta' delle postazioni delle equazioni: una facile, una con le parentesi, una con le frazioni */
export const TRAINING_EQUATION_TIERS = ["easy", "paren", "frac"];

const TRAINING_FRAC_SHOTS = [2, 4]; // colpi minimi delle equazioni con le frazioni
const TRAINING_FRAC_FAMILIES = {
  // x/a + b = 0
  xOverPlus: () => new Equation(new Linear(new Frac(1, pick([2, 3, 5])), signed([1, 2, 3, 4, 5, 6])), 0),
  // x ± p/q = 0
  xPlusFrac: () => {
    const q = pick([2, 3, 5]);
    let p;
    do p = between(1, 2 * q - 1); while (p % q === 0);
    return new Equation(xPlus(new Frac(p * pick([1, -1]), q)), 0);
  },
  // (p/q)x = r con soluzione intera: (2/3)x = 4
  fracCoeff: () => {
    const q = pick([2, 3, 5]);
    let p;
    do p = between(1, 5); while (p % q === 0);
    return new Equation(new Linear(new Frac(p, q), 0), p * signed([1, 2, 3]));
  },
  // a·x + p/q = 0
  intXFrac: () => new Equation(new Linear(pick([2, 3]), new Frac(signed([1, 5]), pick([2, 3]))), 0),
};

export function trainingEquation(tier) {
  switch (tier) {
    case "easy": {                                // x ± a = 0, a·x = 0, x/a = 0
      if (Math.random() < 0.5) return equationLevel(1);
      const a = pick([2, 3, 4, 5, 6, 9, 10]);
      return new Equation(new Linear(Math.random() < 0.5 ? a : new Frac(1, a), 0), 0);
    }
    case "paren":
      return parenEquation();
    default: {
      const [lo, hi] = TRAINING_FRAC_SHOTS;
      let eq;
      for (let i = 0; i < 100; i++) {
        eq = TRAINING_FRAC_FAMILIES[pick(Object.keys(TRAINING_FRAC_FAMILIES))]();
        const k = requiredShots(eq, QX_VALUES);
        if (k >= lo && k <= hi) return eq;
      }
      return eq;
    }
  }
}

// --- Specchio (modalita' solo web): equazioni adatte ai proiettili della fase ---
//   "int"  proiettili 1 2 3 5 o -1 -2 -3 -5: le equazioni di 1 Minuto (livelli 1-3).
//          Coi negativi × e ÷ cambiano anche il segno: x/2 = 0 ×(-2) da' -x = 0 e
//          serve un altro ×(-1). E' il "ragiona al contrario" della modalita'
//   "frac" proiettili 1 1/2 1/3 1/5 (o negativi): equazioni dove contano × e ÷,
//          perche' sommare mezzi e terzi da soli sarebbe lentissimo

const MIRROR_FACTORS = [2, 3, 5, 6, 10, 15];

export function mirrorEquation(kind) {
  if (kind !== "frac") return equationLevel(between(1, 3));
  const r = Math.random();
  if (r < 0.45) {
    // a·x = b con soluzione intera: ×(1/a), a piu' passi se a = 6, 10, 15
    const a = pick(MIRROR_FACTORS);
    return new Equation(new Linear(a, 0), a * pick(coeffSymmetric(0, 6)));
  }
  if (r < 0.8) {
    // x/a + b = 0: via b a colpi di ±1, poi ÷(1/a)
    const a = pick([2, 3, 5]);
    return new Equation(new Linear(new Frac(1, a), pick(coeffSymmetric(0, 4))), 0);
  }
  // x + k/d = 0: un colpo da 1/d (o due, o tre)
  const d = pick([2, 3, 5]);
  return new Equation(xPlus(new Frac(pick(coeffSymmetric(0, 3)), d)), 0);
}

// --- Survivor (survivor_state.py): le formule dipendono dai proiettili posseduti ORA ---
//   numeri:  enemy_number.py   generate_magic_equation
//   boss:    enemy_equation.py generate_magic_equation

/** k-esimo proiettile posseduto (0 = primo), o l'ultimo che c'e' */
const nthValue = (values, k) => values[Math.min(k, values.length - 1)];
const sign = () => pick([-1, 1]);

export function survivorNumber(level, values) {
  switch (level) {
    case "pm1": return new Frac(pick([1, -1]));
    case "pm2": return new Frac(pick([2, -2]));
    case "pm3": return new Frac(pick([3, -3]));
    case "pm4": return new Frac(pick([4, -4]));
    case "pm5": return new Frac(pick([5, -5]));
    case "pm6": return new Frac(pick([6, -6]));
    case "pm_large": return new Frac(pick([50, -50]));
    case "pm_large2": return new Frac(pick([100, -100]));
    case "pm_division":
      return new Frac(pick([50, 64, 81, 100, 144, 128, 125, -50, -64, -81, -100, -144, -128, -125]));
    case "pm_random_value": return new Frac(sign() * pick(values));
    case "pm_random_value_diff": return new Frac(sign() * pick(values) * pick([2, 3]));
    case "pm_random_value_diff_2": return new Frac(sign() * pick(values) * pick([4, 5]));
    case "pm_second_weapon": return new Frac(sign() * nthValue(values, 1));
    case "pm_third_weapon": return new Frac(sign() * nthValue(values, 2));
    case "pm_fourth_weapon": return new Frac(sign() * nthValue(values, 3));
    case "p_second_weapon_rational": return new Frac(1, nthValue(values, 1));
    case "pm_third_weapon_rational": return new Frac(1, nthValue(values, 2));
    case "pm_mixed_weapon_rational": {
      // 1/(a·b), 1/a² o 1/b² con a, b tra il secondo, terzo e quarto proiettile
      let den;
      if (values.length >= 3) {
        const pool = values.length >= 4 ? [values[1], values[2], values[3]] : [values[1], values[2]];
        const a = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
        const b = pick(pool);
        den = pick([a * b, a * a, b * b]);
      } else if (values.length >= 2) {
        den = pick([values[1] ** 2, values[1]]);
      } else {
        den = pick([1, -1]);
      }
      return new Frac(sign(), den);
    }
    default: return new Frac(42);
  }
}

export function survivorEquation(level, values) {
  switch (level) {
    case "pm_random_value": return new Equation(xPlus(-pick(values)), 0);            // x - a = 0
    case "pm_2_3_5": return new Equation(xPlus(-pick([2, 3, 5, -2, -3, -5])), 0);
    case "equazione": {
      const a = pick([2, 3, 5]);
      const b = pick([2, -2, 3, -3, 5, -5, 4, -4, 6, -6, 9, -9, 10, -10, 12, -12]);
      if (Math.random() < 0.5) return new Equation(new Linear(a, b), 0);           // a·x + b = 0
      return new Equation(new Linear(new Frac(1, a), b), 0);                      // x/a + b = 0
    }
    default: return new Equation(Linear.x(), 0);
  }
}

// --- boss del mondo Eqz (stanza 4): x da tutte e due le parti, e i numeri che sputa ---

/** colpi minimi del boss (proiettili 1 2 3 5 e x). Sono i colpi di chi divide appena puo':
 *  chi toglie il termine noto a colpi di 5 e poi divide ne spara anche il doppio */
export const BOSS_SHOTS = [7, 14];

/** a1·x + b1 = a2·x + b2 con la x da entrambe le parti. Portando la x da una parte resta
 *  (a1 - a2)·x, con a1 - a2 da 50 in su ma fatto solo di 2, 3 e 5 (60 = 2·2·3·5, 125 = 5·5·5...):
 *  si divide con i proiettili. La x da spostare (a2) e' piccola, da 1 a 3 colpi del
 *  proiettile "x"; la soluzione e' intera.
 *  Solo web: numeri grandi (b1 da 40 a 99: la x resta a sinistra, ed e' lui da togliere),
 *  tra BOSS_SHOTS[0] e BOSS_SHOTS[1] colpi minimi. */
export const BOSS_COEFFS = [50, 54, 60, 72, 75, 80, 90, 100, 120, 125, 150];

export function bossEquation() {
  let eq = null;
  for (let i = 0; i < 500; i++) {
    const A = pick(BOSS_COEFFS);
    const a2 = pick([-3, -2, -1, 1, 2, 3]);
    const a1 = A + a2;                            // da 47 a 153
    const sol = pick(coeffSymmetric(1, 5));       // soluzione da -5 a 5, mai 0 o ±1
    const b1 = pick(coeffSymmetric(39, 99));
    const b2 = A * sol + b1;                      // a1·sol + b1 = a2·sol + b2
    if (Math.abs(b2) < 20 || Math.abs(b2) > 799) continue;
    eq = new Equation(new Linear(a1, b1), new Linear(a2, b2));
    const k = requiredShots(eq, QX_VALUES);
    if (k >= BOSS_SHOTS[0] && k <= BOSS_SHOTS[1]) return eq;
  }
  return eq;
}

/** Numeri sputati dal boss: ogni ondata ha un tema e si risolve tutta con lo stesso
 *  proiettile, senza cambiarlo di continuo. A giro:
 *    uguali    tutti lo stesso numero         3 3 3 3
 *    opposti   lo stesso numero, ± a caso     3 -3 -3 3
 *    multipli  multipli di quel numero        3 6 9 6 (dalla seconda volta anche negativi)
 *  Il numero (2, 3 o 5) cambia ogni tre ondate. Ritorna la funzione che da' il prossimo. */
export const BOSS_WAVES = ["same", "opposite", "multiples"];

export function bossWave(wave) {
  const kind = BOSS_WAVES[wave % BOSS_WAVES.length];
  const round = Math.floor(wave / BOSS_WAVES.length);
  const v = [2, 3, 5][round % 3] * (kind === "same" ? pick([1, -1]) : 1);
  if (kind === "same") return () => new Frac(v);
  if (kind === "opposite") return () => new Frac(v * pick([1, -1]));
  const signs = round === 0 ? [1] : [1, -1];
  return () => new Frac(v * pick([1, 2, 3]) * pick(signs));
}
