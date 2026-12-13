// Test del mondo Q[x] (solo web): parentesi e colpi per stanza. node tests/qx.mjs
const base = new URL("../src/", import.meta.url).href;
const { default: Frac } = await import(base + "math/fraction.js");
const { Linear } = await import(base + "math/linear.js");
const { Paren } = await import(base + "math/paren.js");
const { generateEnemy, QX_LEVELS, QX_VALUES } = await import(base + "math/generators.js");
const { requiredShots } = await import(base + "math/bulletCost.js");
const { Op } = await import(base + "config/settings.js");

let fails = 0;
const check = (label, got, want) => {
  const ok = got === want;
  if (!ok) fails++;
  if (!ok || process.env.VERBOSE) console.log(ok ? "ok " : "NO ", label.padEnd(44), got, ok ? "" : `(atteso ${want})`);
};
const F = (n, d) => new Frac(n, d);

/** formula come la legge il giocatore (pezzi di tokens.js su una riga) */
function show(expr) {
  const row = (toks) => (typeof toks === "string" ? toks : toks.map((t) => {
    if (t.t === "op") return ` ${t.s} `;
    if (t.t === "frac") return `[${row(t.num)}]/[${row(t.den)}]`;
    return t.s;
  }).join(""));
  return row(expr.toTokens());
}

// --- parentesi: il colpo resta fuori ---
const p = Paren.make(2, 1);
check("2(x + 1)", show(p), "2(x + 1)");
check("2(x + 1) + 1", show(p.apply(Op.ADD, 1)), "2(x + 1) + 1");
check("2(x + 1) - 3", show(p.apply(Op.SUB, 3)), "2(x + 1) - 3");
check("2(x + 1) × 3", show(p.apply(Op.MUL, 3)), "6(x + 1)");
check("2(x + 1) ÷ 3", show(p.apply(Op.DIV, 3)), "[2(x + 1)]/[3]");
check("2(x + 1) ÷ 2: via le parentesi", p.apply(Op.DIV, 2) instanceof Linear, true);
check("  resta x + 1", show(p.apply(Op.DIV, 2)), "x + 1");
check("2(x + 1) + 1 ÷ 2", show(p.apply(Op.ADD, 1).apply(Op.DIV, 2)), "x + [3]/[2]");
check("2(x + 1) + 4 ÷ 2", show(p.apply(Op.ADD, 4).apply(Op.DIV, 2)), "x + 3");
const q = Paren.make(F(1, 2), -3);
check("(x - 3)/2", show(q), "[x - 3]/[2]");
check("(x - 3)/2 + 5", show(q.apply(Op.ADD, 5)), "[x - 3]/[2] + 5");
check("(x - 3)/2 × 2", show(q.apply(Op.MUL, 2)), "x - 3");
check("(x - 3)/2 × 3", show(q.apply(Op.MUL, 3)), "[3(x - 3)]/[2]");
check("(x - 3)/2 ÷ 0: niente", q.apply(Op.DIV, 0), q);
check("2(x + 1) non e' risolta", p.isSolved(), false);
check("2(x + 1) ÷ 2, -1: risolta", p.apply(Op.DIV, 2).apply(Op.SUB, 1).isSolved(), true);
check("colpi di 2(x + 1)", requiredShots(p, QX_VALUES), 2);
check("colpi di 2(x + 1) + 1", requiredShots(p.apply(Op.ADD, 1), QX_VALUES), 2);
check("colpi di (x - 3)/2", requiredShots(q, QX_VALUES), 2);

// --- ogni formula generata ha i colpi minimi nella finestra della sua stanza ---
const OPS = [Op.ADD, Op.SUB, Op.MUL, Op.DIV];
const MAX_SHOTS = 9;

/** colpi minimi veri (ricerca in ampiezza), null se oltre MAX_SHOTS */
function minShots(start) {
  if (start.isSolved()) return 0;
  const seen = new Set([start.toString()]);
  let frontier = [start];
  for (let depth = 1; depth <= MAX_SHOTS; depth++) {
    const next = [];
    for (const e of frontier) {
      for (const v of QX_VALUES) {
        for (const op of OPS) {
          const n = e.apply(op, v);
          if (n.isSolved()) return depth;
          const k = n.toString();
          if (seen.has(k) || k.length > 40) continue;
          seen.add(k);
          next.push(n);
        }
      }
    }
    frontier = next;
  }
  return null;
}

const N = Number(process.env.N || 150);
for (const [level, { shots: [lo, hi] }] of Object.entries(QX_LEVELS)) {
  const hist = {};
  let total = 0;
  let paren = 0;
  let bad = null;
  for (let i = 0; i < N; i++) {
    const { expr } = generateEnemy({ kind: "poly", level: Number(level) });
    const k = minShots(expr);
    if (k === null || k < lo || k > hi) { bad = `${show(expr)} (${k} colpi)`; break; }
    hist[k] = (hist[k] || 0) + 1;
    total += k;
    if (expr instanceof Paren) paren++;
  }
  check(`stanza QX_${level - 3}: ${N} formule tra ${lo} e ${hi} colpi`, bad, null);
  console.log(`    QX_${level - 3}: media ${(total / N).toFixed(2)} colpi ${JSON.stringify(hist)}, parentesi ${Math.round((100 * paren) / N)}%`);
}

console.log(fails ? `\n${fails} test falliti` : "\ntutti i test passati");
process.exit(fails ? 1 : 0);
