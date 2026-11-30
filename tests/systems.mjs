// Test dei sistemi lineari (src/math/systemXY.js): node tests/systems.mjs
const base = new URL("../src/", import.meta.url).href;
const { default: Frac } = await import(base + "math/fraction.js");
const { LinXY, EqXY, findConfronto, findSubstitution, isSystemSolved, generateSystem } = await import(base + "math/systemXY.js");
const { Op } = await import(base + "config/settings.js");

const tok = (ts) => ts.map((k) => k.t === "frac" ? `[${k.num}/${k.den}]` : k.t === "op" ? ` ${k.s} ` : k.s).join("");
const show = (e) => tok(e.toTokens());
let fails = 0;
const check = (label, got, want) => {
  const ok = got === want;
  if (!ok) fails++;
  if (!ok || process.env.VERBOSE) console.log(ok ? "ok " : "NO ", label.padEnd(40), got, ok ? "" : `(atteso ${want})`);
};
const L = (a, b, c) => new LinXY(a, b, c);
const E = (l, r) => new EqXY(l, r);

// --- espressioni e colpi ---
check("2x + 3y - 1", show(L(2, 3, -1)), "2x + 3y - 1");
check("-x + y", show(L(-1, 1, 0)), "-x + y");
check("0", show(L(0, 0, 0)), "0");
check("(3/2)y", show(L(0, new Frac(3, 2), 0)), "[3y/2]");
let e = E(L(1, 0, 2), L(0, 2, 3));
check("x + 2 = 2y + 3", show(e), "x + 2 = 2y + 3");
e = e.apply(Op.SUB, 2);
check("-2", show(e), "x = 2y + 1");
check("+y", show(e.apply(Op.ADD, "y")), "x + y = 3y + 1");
check("×(-1)", show(e.apply(Op.MUL, -1)), "-x = -2y - 1");
check("÷2", show(E(L(2, 0, 0), L(0, 1, 5)).apply(Op.DIV, 2)), "x = [y/2] + [5/2]");
check("× y non fa nulla", show(e.apply(Op.MUL, "y")), "x = 2y + 1");

// --- variabile isolata ---
check("x = 2y + 1 isolata", JSON.stringify(e.isolated() && e.isolated().v), '"x"');
check("-x = ... non isolata", String(E(L(-1, 0, 0), L(0, 2, 1)).isolated()), "null");
check("x = x + y non isolata", String(E(L(1, 0, 0), L(1, 1, 0)).isolated()), "null");
check("3 = y isolata a destra", E(3, L(0, 1, 0)).isolated().side, "rhs");
check("y = 3 riga risolta", String(E(L(0, 1, 0), 3).solvedRow().k), "3");

// --- confronto ---
let c = findConfronto(E(L(2, 0, 0), L(0, 1, 5)), E(L(2, 0, 0), L(0, -1, 11)));
check("2x / 2x", c && show(c.result), "y + 5 = -y + 11");
c = findConfronto(E(L(0, 1, 5), L(2, 0, 0)), E(L(2, 0, 0), L(0, -1, 11)));
check("incrociato rhs/lhs", c && `${c.sideR}/${c.sideS} ${show(c.result)}`, "rhs/lhs y + 5 = -y + 11");
check("membro costante: no", String(findConfronto(E(L(1, 1, 0), 5), E(L(2, -1, 0), 5))), "null");
check("risultato con 2 variabili: no", String(findConfronto(E(L(1, 1, 0), L(2, -1, 0)), E(L(1, 1, 0), 3))), "null");
c = findConfronto(E(L(1, 0, 0), L(0, 2, 1)), E(L(1, 0, 0), L(0, -1, 4)));
check("x = ... / x = ... (precede la sostituzione)", c && show(c.result), "2y + 1 = -y + 4");
check("tiene la riga colpita a parita'", c && c.keep, "R");

// --- sostituzione (solo numerica) ---
const A = E(L(1, 0, 0), L(0, 2, 1));
const B = E(L(3, 2, 0), 19);
check("x = 2y + 1 non si sostituisce", String(findSubstitution(A, B)), "null");
const s = findSubstitution(E(L(0, 1, 0), 2), A);
check("y = 2 si sostituisce", s && `${s.v} ${show(s.expr)}`, "y 2");
check("anche 3 = y", findSubstitution(E(3, L(0, 1, 0)), A)?.v ?? "null", "y");
check("non se l'altra riga non ha y", String(findSubstitution(E(L(0, 1, 0), 2), E(L(1, 0, 0), 5))), "null");
// i passi funzionano anche con un'espressione (non usato in gioco, ma il modello lo sa fare)
let steps = B.substitutionSteps("x", L(0, 2, 1)).map((st) => `${tok(st.lhs)} = ${tok(st.rhs)}`).join(" | ");
check("passi 3(2y+1)", steps, "3(2y + 1) + 2y = 19 | 6y + 3 + 2y = 19 | 8y + 3 = 19");
steps = A.substitutionSteps("y", L(0, 0, 2)).map((st) => `${tok(st.lhs)} = ${tok(st.rhs)}`).join(" | ");
check("passi x = 2(2) + 1", steps, "x = 2(2) + 1 | x = 4 + 1 | x = 5");
steps = E(L(2, 0, 0), L(0, 1, 5)).substitutionSteps("y", L(0, 0, 3)).map((st) => `${tok(st.lhs)} = ${tok(st.rhs)}`).join(" | ");
check("passi coefficiente 1", steps, "2x = (3) + 5 | 2x = 3 + 5 | 2x = 8");
steps = E(L(1, -1, 0), 1).substitutionSteps("y", L(0, 0, -3)).map((st) => `${tok(st.lhs)} = ${tok(st.rhs)}`).join(" | ");
check("passi coefficiente -1", steps, "x - (-3) = 1 | x + 3 = 1 | x + 3 = 1"); // l'ultimo torna nero

// evidenziazione: [..] = token con hl
const hlTok = (ts) => ts.map((k) => { const s = k.t === "op" ? ` ${k.s} ` : k.s; return k.hl ? `[${s}]` : s; }).join("");
const hs = B.substitutionSteps("x", L(0, 2, 1)).map((st) => `${hlTok(st.lhs)} = ${hlTok(st.rhs)}`);
check("evidenzia la parentesi", hs[0], "3([2y][ + ][1]) + 2y = 19");
check("evidenzia i termini distribuiti", hs[1], "[6y][ + ][3] + 2y = 19");
check("forma finale nera", hs[2], "8y + 3 = 19");
const vh = E(L(2, 1, 0), 4).varHighlight("y");
check("evidenzia la variabile da sostituire", `${hlTok(vh.lhs)} = ${hlTok(vh.rhs)}`, "2x[ + ][y] = 4");
check("sistema risolto", String(isSystemSolved(E(L(0, 1, 0), 2), E(5, L(1, 0, 0)))), "true");
check("stessa variabile: no", String(isSystemSolved(E(L(0, 1, 0), 2), E(L(0, 1, 0), 2))), "false");

// --- generatore: partita simulata come la gioca SystemEnemy ---
/** si toglie con ÷2, ÷3 (e ×(-1)): solo fattori 2 e 3 */
const divisible = (n) => { n = Math.abs(n); if (!n) return false; while (n % 2 === 0) n /= 2; while (n % 3 === 0) n /= 3; return n === 1; };
function simulate(sys) {
  let rows = [...sys.rows];
  let phase = "elimina";
  const problems = [];
  const after = (i) => {
    const R = rows[i];
    const S = rows[1 - i];
    if (phase === "elimina") {
      const cf = findConfronto(R, S);
      if (cf) {
        rows = [cf.result, cf.keep === "R" ? R : S];
        phase = "risolvi";
        after(0);
        return;
      }
    }
    const sub = findSubstitution(R, S);
    if (sub) {
      rows[1 - i] = S.substitute(sub.v, sub.expr);
      phase = "risolvi";
      after(1 - i);
    }
  };
  // colpi che riportano le righe alla forma obiettivo; se una regola scatta prima (anche
  // quella e' una strada valida) il giocatore smette di seguire il piano e risolve
  for (let i = 0; i < 2 && phase === "elimina"; i++) {
    for (const shot of sys.fixes[i]) {
      if (phase !== "elimina") break;
      rows[i] = rows[i].apply(shot.op, shot.value);
      after(i);
    }
  }
  if (phase !== "risolvi") problems.push("nessuna eliminazione dopo le correzioni");
  for (let guard = 0; guard < 4 && !isSystemSolved(rows[0], rows[1]); guard++) {
    const i = rows.findIndex((r) => r.vars().length === 1 && !r.solvedRow());
    if (i < 0) { problems.push(`bloccato: ${show(rows[0])} ; ${show(rows[1])}`); break; }
    const v = rows[i].vars()[0];
    const K = rows[i].net(v);
    if (!K.isInteger() || !divisible(K.num)) problems.push(`coefficiente ${K} in ${show(rows[i])}`);
    const val = rows[i].rhs.c.sub(rows[i].lhs.c).div(K);
    if (!val.isInteger()) problems.push(`soluzione non intera ${val}`);
    rows[i] = new EqXY(LinXY.v(v), val); // come se il giocatore l'avesse risolta
    after(i);
  }
  if (!isSystemSolved(rows[0], rows[1])) problems.push("non risolto");
  else {
    for (const r of rows) {
      const { v, k } = r.solvedRow();
      if (!k.equals(sys.solution[v])) problems.push(`${v} = ${k} invece di ${sys.solution[v]}`);
    }
  }
  return problems;
}

{
  for (const level of [1, 2, 3]) {
    let bad = 0;
    let fallback = 0;
    let firstProblem = "";
    for (let n = 0; n < 1000; n++) {
      const sys = generateSystem(level);
      if (!sys.fixes) { fallback++; continue; }
      const p = simulate(sys);
      if (p.length) { bad++; if (!firstProblem) firstProblem = `${show(sys.rows[0])} ; ${show(sys.rows[1])} -> ${p.join(", ")}`; }
    }
    check(`generatore liv ${level}`, `${bad} errori, ${fallback} ripieghi`, "0 errori, 0 ripieghi");
    if (firstProblem) console.log("    es.", firstProblem);
  }
}
// esempi a video
for (const level of [1, 1, 2, 2, 3, 3]) {
  const sys = generateSystem(level);
  console.log(`   livello ${level}: { ${show(sys.rows[0])} ; ${show(sys.rows[1])} }  (x = ${sys.solution.x}, y = ${sys.solution.y})`);
}

console.log(fails ? `\n${fails} test falliti` : "\ntutti i test passati");
process.exit(fails ? 1 : 0);
