// Test della modalita' Specchio (proiettili negativi e frazionari): node tests/mirror.mjs
const base = new URL("../src/", import.meta.url).href;
const { default: Frac } = await import(base + "math/fraction.js");
const { Linear, Equation } = await import(base + "math/linear.js");
const { mirrorEquation } = await import(base + "math/generators.js");
const { Op } = await import(base + "config/settings.js");

let fails = 0;
const check = (label, got, want) => {
  const ok = got === want;
  if (!ok) fails++;
  if (!ok || process.env.VERBOSE) console.log(ok ? "ok " : "NO ", label.padEnd(40), got, ok ? "" : `(atteso ${want})`);
};
const F = (n, d) => new Frac(n, d);

// --- colpi singoli ---
let e = new Equation(new Linear(2, 0), 6).apply(Op.MUL, F(1, 2));
check("2x = 6  x(1/2)", e.toString(), "1x + 0 = 0x + 3");
check("  risolta", e.isSolved(), true);
e = new Equation(new Linear(1, 3), 0).apply(Op.ADD, -3);
check("x + 3 = 0  +(-3)", e.isSolved(), true);
e = new Equation(new Linear(F(1, 2), 0), 0).apply(Op.MUL, -2);
check("x/2 = 0  x(-2) non basta", e.isSolved(), false);
check("  poi x(-1)", e.apply(Op.MUL, -1).isSolved(), true);
e = new Equation(new Linear(F(1, 3), 0), 4).apply(Op.DIV, F(1, 3));
check("x/3 = 4  ÷(1/3)", e.toString(), "1x + 0 = 0x + 12");
e = new Equation(new Linear(1, F(1, 2)), 0).apply(Op.SUB, F(-1, 2));
check("x + 1/2 = 0  -(-1/2) aggiunge", e.toString(), "1x + 1 = 0x + 1/2");

// --- ogni equazione generata si risolve coi proiettili della sua fase ---
const PHASES = {
  normale: { gen: "int", values: [1, 2, 3, 5] },
  negativi: { gen: "int", values: [-1, -2, -3, -5] },
  frazioni: { gen: "frac", values: [1, F(1, 2), F(1, 3), F(1, 5)] },
  "frazioni negative": { gen: "frac", values: [-1, F(-1, 2), F(-1, 3), F(-1, 5)] },
};
const OPS = [Op.ADD, Op.SUB, Op.MUL, Op.DIV];
const MAX_SHOTS = 10;
const big = (f) => Math.abs(f.num) > 2000 || f.den > 2000;

/** colpi minimi (ricerca in ampiezza), null se oltre MAX_SHOTS */
function minShots(start, values) {
  if (start.isSolved()) return 0;
  const seen = new Set([start.toString()]);
  let frontier = [start];
  for (let depth = 1; depth <= MAX_SHOTS; depth++) {
    const next = [];
    for (const eq of frontier) {
      for (const v of values) {
        for (const op of OPS) {
          const n = eq.apply(op, v);
          if (n.isSolved()) return depth;
          if ([n.lhs.a, n.lhs.b, n.rhs.a, n.rhs.b].some(big)) continue;
          const k = n.toString();
          if (seen.has(k)) continue;
          seen.add(k);
          next.push(n);
        }
      }
    }
    frontier = next;
  }
  return null;
}

const N = Number(process.env.N || 60);
for (const [name, ph] of Object.entries(PHASES)) {
  let worst = 0;
  let bad = null;
  for (let i = 0; i < N; i++) {
    const eq = mirrorEquation(ph.gen);
    const k = minShots(eq, ph.values);
    if (k === null) { bad = eq.toString(); break; }
    worst = Math.max(worst, k);
  }
  check(`${name}: ${N} equazioni risolvibili`, bad, null);
  console.log(`    ${name}: al massimo ${worst} colpi`);
}

console.log(fails ? `\n${fails} test falliti` : "\ntutti i test passati");
process.exit(fails ? 1 : 0);
