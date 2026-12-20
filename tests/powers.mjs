// Test della modalita' di prova Potenze e radici (solo web). node tests/powers.mjs
const base = new URL("../src/", import.meta.url).href;
const { default: Frac } = await import(base + "math/fraction.js");
const { PowSide, PowerEquation, generatePowers, POWER_KINDS } = await import(base + "math/powers.js");
const { Op } = await import(base + "config/settings.js");

let fails = 0;
const check = (label, got, want) => {
  if (got === want) return;
  fails++;
  console.log("NO ", label.padEnd(40), got, `(atteso ${want})`);
};

const { ADD, SUB, MUL, DIV, POW, ROOT } = Op;
/** k·x^e + d = c, poi i colpi uno dopo l'altro */
const play = (k, e, d, c, ...shots) => shots.reduce((eq, [op, v]) => eq.apply(op, v),
  new PowerEquation(PowSide.make(Frac.from(k), "x", Frac.from(e), Frac.from(d)), PowSide.number(c)));
const half = new Frac(1, 2);
const third = new Frac(1, 3);

check("formula", String(play(2, 3, 1, 17)), "2x^3 + 1 = 17");
check("formula radice", String(play(3, third, -1, 5)), "33√{x} - 1 = 5");
check("x² = 49", String(play(1, 2, 0, 49, [ROOT, 2])), "x = ±7");
check("x³ = -8", String(play(1, 3, 0, -8, [ROOT, 3])), "x = -2");
check("x⁴ = 16, una radice", String(play(1, 4, 0, 16, [ROOT, 2])), "x^2 = 4");
check("x⁴ = 16, due radici", String(play(1, 4, 0, 16, [ROOT, 2], [ROOT, 2])), "x = ±2");
check("x⁶ = 64: √ poi ³√", String(play(1, 6, 0, 64, [ROOT, 2], [ROOT, 3])), "x = ±2");
check("x⁶ = 64: ³√ poi √", String(play(1, 6, 0, 64, [ROOT, 3], [ROOT, 2])), "x = ±2");
check("x² = 7", String(play(1, 2, 0, 7, [ROOT, 2])), "x = ±√{7}");
check("x² = -9: nessun effetto", String(play(1, 2, 0, -9, [ROOT, 2])), "x^2 = -9");
check("x² = -9: motivo", play(1, 2, 0, -9, [ROOT, 2]).note, "no_root");
check("troppo grande", play(1, 2, 0, 144, [POW, 5]).note, "too_big");
check("potenza 1 e radice 1", String(play(2, 3, 1, 17, [POW, 1], [ROOT, 1])), "2x^3 + 1 = 17");
check("√x = 5", String(play(1, half, 0, 5, [POW, 2])), "x = 25");
check("³√x = -2", String(play(1, third, 0, -2, [POW, 3])), "x = -8");
check("2x³ + 1 = 17", String(play(2, 3, 1, 17, [SUB, 1], [DIV, 2], [ROOT, 3])), "x = 2");
check("4x² = 36", String(play(4, 2, 0, 36, [ROOT, 2])), "2x = ±6");
check("2x = ±6 + 1", String(play(4, 2, 0, 36, [ROOT, 2], [ADD, 1])), "2x + 1 = ±6 + 1");
check("±: elevare lo toglie", String(play(4, 2, 0, 36, [ROOT, 2], [POW, 2])), "4x^2 = 36");
check("radice troppo presto", String(play(2, 2, 0, 18, [ROOT, 2])), "√{2x^2} = √{18}");
check("... e si torna indietro", String(play(2, 2, 0, 18, [ROOT, 2], [POW, 2])), "2x^2 = 18");
check("radice di una somma", String(play(1, 2, 3, 12, [ROOT, 2])), "√{x^2 + 3} = √{12}");
check("potenza di una somma", String(play(1, 2, 3, 12, [POW, 2])), "(x^2 + 3)^2 = 144");
check("... e si torna indietro", String(play(1, 2, 3, 12, [POW, 2], [ROOT, 2])), "x^2 + 3 = ±12".replace("±", ""));
check("meno davanti", String(play(-1, 3, 0, 8, [ROOT, 3], [DIV, -1])), "x = -2");

// --- partite a caso: il lato senza x deve sempre valere quanto quello con la x ---
const realRoot = (v, n) => (v < 0 && n % 2 ? -((-v) ** (1 / n)) : v ** (1 / n));
const VALUES = [1, 2, 3, 5];
const OPS = [ADD, SUB, MUL, DIV, POW, ROOT];
const pick = (l) => l[Math.floor(Math.random() * l.length)];
let compared = 0;
for (let i = 0; i < 20000; i++) {
  let eq = generatePowers(POWER_KINDS[i % 4]);
  const { k, e, d } = eq.side;
  const core = eq.other.d.sub(d).div(k);
  const x = realRoot(core.num / core.den, e.num) ** e.den;
  const path = [String(eq)];
  for (let s = 0; s < 8 && !eq.isSolved(); s++) {
    const [op, v] = [pick(OPS), pick(VALUES)];
    eq = eq.apply(op, v);
    path.push(`${op}${v}: ${eq}`);
    const [lhs] = eq.side.values(x);
    if (Number.isNaN(lhs)) break;   // radice pari di un valore negativo: ramo scartato
    // vicino a 0 la radice ingigantisce l'arrotondamento di x (1e-16 -> 1e-3): niente confronto
    if (op === ROOT && eq.other.isNumber() && eq.other.d.isZero()) break;
    compared++;
    if (!eq.other.values().some((y) => Math.abs(y - lhs) <= 1e-6 * Math.max(1, Math.abs(y), Math.abs(lhs)))) {
      fails++;
      if (fails < 10) console.log("NO  lati diversi, x =", x, "\n   ", path.join("\n    "));
      break;
    }
  }
}

// --- ogni equazione generata si risolve: via il termine noto, il coefficiente, poi e ---
let longest = 0;
for (let i = 0; i < 20000; i++) {
  let eq = generatePowers(POWER_KINDS[i % 4]);
  const start = String(eq);
  let shots = 0;
  const shoot = (op, v) => { eq = eq.apply(op, v); shots++; };
  while (!eq.isSolved() && shots < 12) {
    const { k, e, d } = eq.side;
    if (!d.isZero()) {
      const v = [5, 3, 2, 1].find((n) => n <= Math.abs(d.num));
      shoot(d.sign() > 0 ? SUB : ADD, v);
    } else if (k.den > 1) shoot(MUL, k.den);
    else if (Math.abs(k.num) > 1) shoot(DIV, Math.abs(k.num));
    else if (k.sign() < 0) break;
    else if (e.den > 1) shoot(POW, [2, 3, 5].find((n) => e.den % n === 0));
    else shoot(ROOT, [2, 3, 5].find((n) => e.num % n === 0));
    if (eq.note) break;
  }
  longest = Math.max(longest, shots);
  if (!eq.isSolved()) { fails++; if (fails < 10) console.log("NO  non risolta:", start, "->", String(eq), eq.note); }
}

for (const kind of POWER_KINDS) console.log(kind.padEnd(12), Array.from({ length: 6 }, () => String(generatePowers(kind))).join("   "));
console.log(`${compared} passaggi confrontati, al massimo ${longest} colpi`);
console.log(fails ? `${fails} errori` : "tutto ok");
process.exit(fails ? 1 : 0);
