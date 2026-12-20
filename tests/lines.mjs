// Test della modalita' di prova Geometria (solo web). node tests/lines.mjs
const base = new URL("../src/", import.meta.url).href;
const { generateLines, LineEquation, lineShots, clipLine, lineDistance, toNumber } = await import(base + "math/lines.js");
const { EqXY, LinXY } = await import(base + "math/systemXY.js");
const { Op } = await import(base + "config/settings.js");

let fails = 0;
const ok = (cond, ...msg) => { if (!cond && ++fails < 10) console.log("NO ", ...msg); };

const e = new LineEquation(new EqXY(new LinXY(2, -1, 3), 0));      // 2x - y + 3 = 0
ok(!e.isSolved() && e.apply(Op.ADD, "y").isSolved(), "2x - y + 3 = 0, +y");
ok(!new LineEquation(new EqXY(LinXY.v("x"), LinXY.v("y", 2))).isSolved(), "x = 2y non e' risolta");

let max = 0;
for (let g = 0; g < 4000; g++) {
  const lines = generateLines(8);
  ok(new Set(lines.map((l) => String(l.line().m))).size === 8, "pendenze ripetute");
  for (let l of lines) {
    const start = String(l);
    const { m, q } = l.line();
    const net = l.eq.netLin();
    const want = lineShots(net.a.num, net.b.num, net.c.num);
    ok(!l.isSolved(), "gia' risolta", start);
    let shots = 0;
    const shoot = (op, v) => { l = l.apply(op, v); shots++; };
    if (net.b.num < 0) {
      while (!l.eq.lhs.b.isZero()) shoot(Op.ADD, "y");
      // il termine noto scritto a destra va ancora portato di la'
      while (!l.eq.rhs.c.isZero()) {
        const v = [5, 3, 2, 1].find((n) => n <= Math.abs(l.eq.rhs.c.num));
        shoot(l.eq.rhs.c.sign() > 0 ? Op.SUB : Op.ADD, v);
      }
      if (!l.eq.rhs.b.isOne()) shoot(Op.DIV, l.eq.rhs.b.num);
    } else {
      while (!l.eq.lhs.a.isZero()) shoot(l.eq.lhs.a.sign() > 0 ? Op.SUB : Op.ADD, "x");
      while (!l.eq.lhs.c.isZero()) {
        const v = [5, 3, 2, 1].find((n) => n <= Math.abs(l.eq.lhs.c.num));
        shoot(l.eq.lhs.c.sign() > 0 ? Op.SUB : Op.ADD, v);
      }
      if (!l.eq.lhs.b.isOne()) shoot(Op.DIV, l.eq.lhs.b.num);
      ok(shots <= want + 2, "troppi colpi", start, shots, want);
    }
    max = Math.max(max, shots);
    ok(l.isSolved(), "non risolta", start, "->", String(l));
    ok(l.line().m.equals(m) && l.line().q.equals(q), "i colpi cambiano la retta", start);
    const [mm, qq] = [toNumber(m), toNumber(q)];
    const seg = clipLine(mm, qq, 10);
    ok(seg && seg.every(([x, y]) => Math.abs(x) <= 10.001 && Math.abs(y) <= 10.001 && lineDistance(mm, qq, x, y) < 1e-9), "ritaglio", start);
  }
}
ok(Math.abs(lineDistance(1, 0, 1, 0) - Math.SQRT1_2) < 1e-12, "distanza");
ok(clipLine(0, 11, 10) === null && clipLine(1, 25, 10) === null, "retta fuori dal piano");
console.log(`al massimo ${max} colpi;`, fails ? `${fails} errori` : "tutto ok");
process.exit(fails ? 1 : 0);
