// Test della modalita' Fisica (src/math/physics.js, src/config/physics.js): node tests/physics.mjs
//
//  - ogni formula, per ogni lettera che si puo' chiedere, si risolve coi SOLI proiettili
//    della sua manche (soluzione piu' corta trovata provandole tutte);
//  - colpi a caso: i due lati valgono quanto gli stessi conti fatti sui numeri (modulo un primo),
//    e sparando i colpi inversi si torna alla formula di partenza;
//  - aspetto delle formule, lettera evidenziata, glifi presenti nei font.
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).href;
const { ROUNDS, physicsDeck } = await import(`${SRC}config/physics.js`);
const { Sym, PhysicsEquation, formulaTargets, formulaLetters } = await import(`${SRC}math/physics.js`);
const { Op } = await import(`${SRC}config/settings.js`);

let failed = 0;
const check = (ok, msg) => { if (!ok) { failed++; console.log("ERRORE", msg); } };
const eq = (got, want) => check(got === want, `atteso ${want}, ottenuto ${got}`);
const OPS = [Op.ADD, Op.SUB, Op.MUL, Op.DIV]; // potenza e radice sono solo di "Potenze e radici"
const OPPOSITE = { [Op.ADD]: Op.SUB, [Op.SUB]: Op.ADD, [Op.MUL]: Op.DIV, [Op.DIV]: Op.MUL };
const pick = (l) => l[Math.floor(Math.random() * l.length)];

// --- aspetto ---
const S = (s) => new Sym(s);
const shoot = (formula, target, ...shots) => shots.reduce((e, [op, v]) => e.apply(op, v), PhysicsEquation.parse(formula, target)).toString();
eq(shoot("F = m a", "m"), "F=ma");
eq(shoot("E = m v^2 / 2", "m"), "E=mv^2/2");
eq(shoot("F = G M m / r^2", "M"), "F=GMm/(r^2)");
eq(shoot("T = 1 / f", "f"), "T=1/f");
eq(shoot("F = m a", "m", [Op.DIV, S("a")]), "F/a=m");
eq(shoot("v = s / t", "t", [Op.MUL, S("t")], [Op.DIV, S("v")]), "t=s/v");
eq(shoot("v = u + a t", "a", [Op.SUB, S("u")], [Op.DIV, S("t")]), "(v-u)/t=a");
eq(shoot("F = m a", "m", [Op.SUB, S("F")]), "0=ma-F");
eq(shoot("F = m a", "m", [Op.MUL, -1], [Op.DIV, S("a")]), "-F/a=-m");
eq(shoot("T = 1 / f", "f", [Op.MUL, S("f")], [Op.DIV, S("T")]), "f=1/T");
eq(String(formulaTargets("E = m v^2 / 2")), "m");
eq(String(formulaTargets("F = G M m / r^2")), "G,M,m");
eq(String(formulaTargets("v = s / t")), "s,t");
// t da tutte e due le parti non e' risolta, e nemmeno -m
check(!PhysicsEquation.parse("t = s / t", "t").isSolved(), "t = s/t non e' risolta");
check(!PhysicsEquation.parse("F = m a", "m").apply(Op.MUL, -1).apply(Op.DIV, S("a")).isSolved(), "-m non e' risolta");
// la lettera cercata, e solo lei, e' evidenziata ovunque compaia
const lit = (toks) => toks.flatMap((k) => (k.t === "frac" ? [...lit(k.num), ...lit(k.den)] : k.hl ? [k.s] : []));
eq(lit(PhysicsEquation.parse("v = s / t", "t").toTokens()).join(), "t");
eq(lit(PhysicsEquation.parse("F = m a", "m").apply(Op.ADD, S("m")).toTokens()).join(), "m,m,m"); // F + m = ma + m

// --- ogni formula si risolve coi proiettili della manche ---
/** colpi minimi (ricerca in ampiezza), null oltre maxDepth */
function minShots(start, values, maxDepth) {
  const seen = new Set([start.toString()]);
  let frontier = [start];
  for (let d = 1; d <= maxDepth; d++) {
    const next = [];
    for (const e of frontier) {
      for (const op of OPS) {
        for (const v of values) {
          const n = e.apply(op, v);
          const k = n.toString();
          if (seen.has(k)) continue;
          seen.add(k);
          if (n.isSolved()) return d;
          next.push(n);
        }
      }
    }
    frontier = next;
  }
  return null;
}

let total = 0;
for (const round of ROUNDS) {
  check(round.values.length <= 7, `${round.title}: ${round.values.length} proiettili`);
  const letters = new Set(round.values.map(String));
  const line = [];
  for (const f of round.formulas) {
    check(formulaLetters(f).every((l) => letters.has(l)), `${f}: usa lettere fuori dai proiettili`);
    const targets = formulaTargets(f);
    check(targets.length > 0, `${f}: nessuna lettera da chiedere`);
    for (const t of targets) {
      total++;
      const start = PhysicsEquation.parse(f, t, round.values);
      check(!start.isSolved(), `${f} (${t}): gia' risolta in partenza`);
      // prima i colpi utili (× e ÷), che bastano per i prodotti; il 4 basta a tutte le formule
      const n = minShots(start, round.values.filter((v) => typeof v === "number" || formulaLetters(f).includes(v.s)), 4);
      check(n !== null, `${f} (${t}): non si risolve in 4 colpi`);
      line.push(`${f.replace(/ /g, "")}[${t}]:${n}`);
    }
  }
  console.log(round.title.padEnd(26), line.join("  "));
}
console.log("formule", ROUNDS.reduce((n, r) => n + r.formulas.length, 0), "| richieste possibili", total);

// --- colpi a caso contro i numeri ---
const P = 1000000007n;
const mod = (n) => ((n % P) + P) % P;
const pow = (b, e) => { let r = 1n; b = mod(b); while (e > 0n) { if (e & 1n) r = (r * b) % P; b = (b * b) % P; e >>= 1n; } return r; };
const inv = (n) => pow(n, P - 2n);
let runs = 0;
for (const round of ROUNDS) {
  const num = new Map(round.values.filter((v) => v instanceof Sym).map((v, i) => [v.s, BigInt(7919 * (i + 3) + 104729)]));
  const value = (v) => (v instanceof Sym ? num.get(v.s) : mod(BigInt(v)));
  const evalSide = (side, vars) => {
    let sum = 0n;
    for (const [k, c] of side) {
      let term = mod(BigInt(c.num)) * inv(BigInt(c.den));
      k.split(",").forEach((e, i) => { const b = num.get(vars[i]); term = (term % P) * (e < 0 ? pow(inv(b), BigInt(-e)) : pow(b, BigInt(e))); });
      sum += mod(term);
    }
    return mod(sum);
  };
  const deck = physicsDeck(round);
  for (let i = 0; i < 300; i++) {
    const start = deck.next();
    let e = start;
    let l = evalSide(e.lhs, e.vars);
    let r = evalSide(e.rhs, e.vars);
    const shots = [];
    for (let j = 0; j < 30; j++) {
      const op = pick(OPS);
      const v = pick(round.values);
      shots.push([op, v]);
      e = e.apply(op, v);
      const n = value(v);
      const step = (x) => mod(op === Op.ADD ? x + n : op === Op.SUB ? x - n : op === Op.MUL ? x * n : x * inv(n));
      l = step(l);
      r = step(r);
    }
    check(evalSide(e.lhs, e.vars) === l && evalSide(e.rhs, e.vars) === r, `conti sbagliati: ${start} -> ${e}`);
    for (const [op, v] of shots.reverse()) e = e.apply(OPPOSITE[op], v);
    eq(e.toString(), start.toString());
    runs++;
  }
}
console.log("partite a caso", runs, "da 30 colpi");

// --- il mazzo copre tutte le formule a ogni giro, senza ripetizioni di fila ---
for (const round of ROUNDS) {
  const deck = physicsDeck(round);
  const n = round.formulas.length;
  const seq = Array.from({ length: n * 20 }, () => deck.next());
  for (let i = 0; i < seq.length; i += n) check(new Set(seq.slice(i, i + n).map(String)).size === n, `${round.title}: giro con formule ripetute`);
  for (let i = 1; i < seq.length; i++) check(String(seq[i]) !== String(seq[i - 1]), `${round.title}: ${seq[i]} due volte di fila`);
}

// --- le lettere ci sono in tutti i font delle formule ---
for (const size of [10, 12, 16]) {
  const xml = readFileSync(new URL(`../assets/fonts/trebuc${size}.xml`, import.meta.url), "utf8");
  for (const ch of new Set(ROUNDS.flatMap((r) => r.values.map(String)).join(""))) {
    check(xml.includes(`<char id="${ch.codePointAt(0)}"`), `trebuc${size}: manca "${ch}"`);
  }
}

console.log(failed ? `\n${failed} errori` : "\ntutti i test passati");
process.exit(failed ? 1 : 0);
