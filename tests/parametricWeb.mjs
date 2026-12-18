// Test della modalita' Parametrico sul web (src/math/parametric.js): node tests/parametricWeb.mjs
import { Op } from "../src/config/settings.js";
import { XSide, ParametricEquation, generateParametric } from "../src/math/parametric.js";
import { Rat } from "../src/math/symbolic.js";

let bad = 0;
const check = (name, got, want) => { if (got !== want) { bad++; console.log("ERRORE", name, "| avuto:", got, "| atteso:", want); } };
const shoot = (eq, shots) => shots.reduce((e, [op, v]) => e.apply(op, v), eq);
const { ADD, SUB, MUL, DIV } = Op;

// parentesi: 2(x + b) = 1 resta chiusa finche' non si divide per 2
const p = new ParametricEquation(XSide.x().apply(ADD, "b").wrap(MUL, 2), Rat.of(1));
check("paren", p.toString(), "2(x + b) = 1");
check("paren -b", shoot(p, [[SUB, "b"]]).toString(), "2(x + b) - b = 1 - b");
check("paren ×a", shoot(p, [[MUL, "a"]]).toString(), "2a(x + b) = a");
check("paren ÷a", shoot(p, [[DIV, "a"]]).toString(), "\\frac{2(x + b)}{a} = \\frac{1}{a}");
check("paren ÷2", shoot(p, [[DIV, 2]]).toString(), "x + b = \\frac{1}{2}");
check("paren risolta", shoot(p, [[DIV, 2], [SUB, "b"]]).isSolved(), true);
check("negativa", shoot(p, [[DIV, 2], [MUL, -1]]).toString(), "-x - b = -\\frac{1}{2}");
// quadrati: via con due divisioni
const q = new ParametricEquation(XSide.x().apply(MUL, "a").apply(MUL, "a"), Rat.of("b"));
check("quadrato", q.toString(), "a^2x = b");
check("quadrato ÷a", shoot(q, [[DIV, "a"]]).toString(), "ax = \\frac{b}{a}");
check("quadrato ÷a÷a", shoot(q, [[DIV, "a"], [DIV, "a"]]).isSolved(), true);
const s = new ParametricEquation(XSide.x().apply(ADD, "a").apply(MUL, "a"), Rat.of("b"));
check("termine", s.toString(), "ax + a^2 = b");
check("termine ÷a", shoot(s, [[DIV, "a"]]).toString(), "x + a = \\frac{b}{a}");

// la stessa funzione, espansa: deve seguire i conti di Rat (verificati contro sympy)
const X = Rat.of("x");
const expand = (side) => side.k.times(side.inner ? expand(side.inner) : X).plus(side.d);
const str = (r) => JSON.stringify([[...r.num].map(([k, c]) => `${k}:${c}`).sort(), r.den]);
const AMMO = ["a", "b", -1, 2];
const pick = (l) => l[Math.floor(Math.random() * l.length)];
const N = 4000;
for (let level = 1; level <= 5; level++) {
  let paren = 0;
  let square = 0;
  const ex = new Set();
  for (let i = 0; i < N; i++) {
    const eq = generateParametric(level);
    const name = eq.toString();
    if (name.includes("(")) paren++;
    if (name.includes("^2")) square++;
    if (ex.size < 14) ex.add(name);
    if (name.includes("^3")) check("cubo", name, "");
    check(`gia' risolta ${name}`, eq.isSolved(), false);
    check(`colpi ${name}`, eq.solution.length, level);
    check(`munizioni ${name}`, eq.solution.every(([op, v]) => AMMO.includes(v) || (v === 1 && (op === ADD || op === SUB))), true);
    check(`soluzione ${name}`, shoot(eq, eq.solution).isSolved(), true);
    // colpi a caso: i conti tornano, e annullandoli si riottiene la stessa equazione
    let e = eq;
    let full = expand(eq.side);
    const undo = [];
    const inv = { [ADD]: SUB, [SUB]: ADD, [MUL]: DIV, [DIV]: MUL };
    for (let j = 0; j < 8; j++) {
      const shot = [pick([ADD, SUB, MUL, DIV]), pick(AMMO)];
      e = e.apply(...shot);
      full = full.apply(...shot);
      check(`conti ${name} ${shot}`, str(expand(e.side)), str(full));
      undo.unshift([inv[shot[0]], shot[1]]);
    }
    check(`annullare ${name}`, shoot(shoot(e, undo), eq.solution).isSolved(), true);
  }
  console.log(`livello ${level}: parentesi ${Math.round((100 * paren) / N)}%, quadrati ${Math.round((100 * square) / N)}%`);
  console.log("   " + [...ex].join("   "));
}
console.log(bad ? `ERRORI: ${bad}` : "tutti ok");
process.exit(bad ? 1 : 0);
