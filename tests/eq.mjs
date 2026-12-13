// Test del mondo Eqz (solo web): equazioni con le parentesi, boss e ondate. node tests/eq.mjs
const base = new URL("../src/", import.meta.url).href;
const { default: Frac } = await import(base + "math/fraction.js");
const { Linear, Equation } = await import(base + "math/linear.js");
const { Paren } = await import(base + "math/paren.js");
const { generateEnemy, parenEquation, bossEquation, bossWave, BOSS_SHOTS, BOSS_WAVES } = await import(base + "math/generators.js");
const { requiredShots } = await import(base + "math/bulletCost.js");
const { Op } = await import(base + "config/settings.js");

let fails = 0;
const check = (label, got, want) => {
  const ok = got === want;
  if (!ok) fails++;
  if (!ok || process.env.VERBOSE) console.log(ok ? "ok " : "NO ", label.padEnd(48), got, ok ? "" : `(atteso ${want})`);
};
const show = (expr) => {
  const row = (toks) => (typeof toks === "string" ? toks : toks.map((t) => {
    if (t.t === "op") return ` ${t.s} `;
    if (t.t === "frac") return `[${row(t.num)}]/[${row(t.den)}]`;
    return t.s;
  }).join(""));
  return row(expr.toTokens());
};
const VALUES = [1, 2, 3, 5];

// --- equazione con le parentesi ---
let e = new Equation(Paren.make(2, 1), 6);
check("2(x + 1) = 6", show(e), "2(x + 1) = 6");
check("  soluzione", String(e.solution()), "2");
check("  ÷2", show(e.apply(Op.DIV, 2)), "x + 1 = 3");
check("  ÷2, -1: risolta", e.apply(Op.DIV, 2).apply(Op.SUB, 1).isSolved(), true);
check("  -1 prima: le parentesi restano", show(e.apply(Op.SUB, 1)), "2(x + 1) - 1 = 5");
check("  colpi minimi", requiredShots(e, VALUES), 2);
e = new Equation(Paren.make(new Frac(1, 2), -3), 4);
check("(x - 3)/2 = 4", show(e), "[x - 3]/[2] = 4");
check("  ×2", show(e.apply(Op.MUL, 2)), "x - 3 = 8");
check("  soluzione", String(e.solution()), "11");
check("2x + 3 = 0 come prima", show(new Equation(new Linear(2, 3), 0)), "2x + 3 = 0");

// --- colpi minimi veri (ricerca in ampiezza) ---
const OPS = [Op.ADD, Op.SUB, Op.MUL, Op.DIV];
function minShots(start, max = 8) {
  if (start.isSolved()) return 0;
  const seen = new Set([start.toString()]);
  let frontier = [start];
  for (let depth = 1; depth <= max; depth++) {
    const next = [];
    for (const s of frontier) for (const v of VALUES) for (const op of OPS) {
      const n = s.apply(op, v);
      if (n.isSolved()) return depth;
      const k = n.toString();
      if (seen.has(k) || k.length > 50) continue;
      seen.add(k);
      next.push(n);
    }
    frontier = next;
  }
  return null;
}

const N = Number(process.env.N || 150);
let bad = null;
let worst = 0;
for (let i = 0; i < N && !bad; i++) {
  const eq = parenEquation();
  const k = minShots(eq);
  if (k === null || k !== requiredShots(eq, VALUES) || !eq.solution().isInteger()) bad = `${show(eq)} (${k})`;
  worst = Math.max(worst, k ?? 0);
}
check(`${N} equazioni con parentesi: soluzione intera, colpi giusti`, bad, null);
console.log(`    al massimo ${worst} colpi`);

let parens = 0;
for (let i = 0; i < 1000; i++) if (generateEnemy({ kind: "equation", level: 3, paren: 0.35 }).expr.lhs instanceof Paren) parens++;
check("stanza 3: circa un terzo con le parentesi", parens > 280 && parens < 420, true);
check("stanze 1 e 2 (e 1 Minuto): mai", generateEnemy({ kind: "equation", level: 3 }).expr.lhs instanceof Paren, false);

// --- boss: numeri grandi ---
bad = null;
let sum = 0;
for (let i = 0; i < N && !bad; i++) {
  const eq = bossEquation();
  const k = requiredShots(eq, VALUES);
  sum += k;
  // la x che resta, (a1 - a2)·x, e' grande e si divide solo con i proiettili 2, 3 e 5
  let A = eq.lhs.a.sub(eq.rhs.a).num;
  const big = A >= 50;
  for (const p of [2, 3, 5]) while (A % p === 0) A /= p;
  if (k < BOSS_SHOTS[0] || k > BOSS_SHOTS[1] || !eq.solution().isInteger() || !big || A !== 1) bad = `${eq} (${k})`;
}
check(`boss: ${N} equazioni tra ${BOSS_SHOTS[0]} e ${BOSS_SHOTS[1]} colpi`, bad, null);
console.log(`    in media ${(sum / N).toFixed(1)} colpi, es. ${show(bossEquation())}`);

// --- ondate: un proiettile per ondata ---
for (let wave = 0; wave < 9; wave++) {
  const next = bossWave(wave);
  const nums = Array.from({ length: 12 }, () => next().num);
  const v = Math.min(...nums.map(Math.abs));
  const kind = BOSS_WAVES[wave % 3];
  let ok;
  if (kind === "same") ok = nums.every((n) => n === nums[0]);
  else if (kind === "opposite") ok = nums.every((n) => Math.abs(n) === v);
  else ok = nums.every((n) => n % v === 0 && Math.abs(n) <= 3 * v);
  check(`ondata ${wave + 1} (${kind}): ${nums.join(" ")}`.slice(0, 48), ok, true);
}

console.log(fails ? `\n${fails} test falliti` : "\ntutti i test passati");
process.exit(fails ? 1 : 0);
