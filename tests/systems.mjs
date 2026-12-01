// Test dei sistemi lineari (src/math/systemXY.js): node tests/systems.mjs
const base = new URL("../src/", import.meta.url).href;
const { default: Frac } = await import(base + "math/fraction.js");
const { LinXY, EqXY, findConfronto, findSubstitution, isSystemSolved, generateSystem, nextRule, applyRule, playthrough, blockedConfronto, eqKey, runRules, fallback, LEVELS, MAX_LEVEL } = await import(base + "math/systemXY.js");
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

// --- z e 3x3 ---
const Z = (a, b, c, d) => new LinXY(a, b, c, d);
check("x + 2y - z + 1", show(Z(1, 2, 1, -1)), "x + 2y - z + 1");
check("+z", show(E(Z(1, 0, 0, 0), Z(0, 1, 0, 0)).apply(Op.ADD, "z")), "x + z = y + z");
check("z = 3 isolata", String(E(Z(0, 0, 0, 1), 3).solvedRow().k), "3");
check("x = y + z non risolta", String(E(Z(1, 0, 0, 0), Z(0, 1, 0, 1)).solvedRow()), "null");
c = findConfronto(E(Z(1, 0, 0, 0), Z(0, 1, 1, 1)), E(Z(1, 0, 0, 0), Z(0, 2, 3, -1)));
check("3x3: da 3 a 2 variabili", c && show(c.result), "y + z + 1 = 2y - z + 3");
// 2y = z + 3 (y, z) e 2y = x + 2z (x, y, z): via la y, il risultato (x, z) prende il posto della riga a 3
c = findConfronto(E(Z(0, 2, 0, 0), Z(0, 0, 3, 1)), E(Z(0, 2, 0, 0), Z(1, 0, 0, 2)));
check("3x3: 2 var con 3 var, sostituisce quella a 3", c && `${show(c.result)} tieni ${c.keep}`, "z + 3 = x + 2z tieni R");
// il caso segnalato: -2y - 2z = -x - 2y - z ; -x = -2y - 2z  -> via la x
c = findConfronto(E(Z(0, -2, 0, -2), Z(-1, -2, 0, -1)), E(Z(-1, 0, 0, 0), Z(0, -2, 0, -2)));
check("3x3: eliminazione che prima era bloccata", c && `${show(c.result)} tieni ${c.keep}`, "-x - 2y - z = -x tieni R");
// membro uguale "z" ma la z c'e' anche dall'altra parte: niente confronto, ma si avvisa
{
  const R = E(Z(2, -1, -6, 0), Z(0, 0, 0, 1));
  const S2 = E(Z(new Frac(1, 2), new Frac(1, 2), new Frac(-5, 2), new Frac(1, 2)), Z(0, 0, 0, 1));
  check("membro uguale ma z anche dall'altra parte", String(findConfronto(R, S2)), "null");
  const b = blockedConfronto(R, S2);
  check("avviso: la z", b && b.vars.join(), "z");
  check("niente avviso se il confronto c'e'", String(blockedConfronto(E(Z(1, 0, 0, 0), Z(0, 1, 1, 1)), E(Z(1, 0, 0, 0), Z(0, 2, 3, -1)))), "null");
  const hl = R.termsHighlight(["z"], "rhs");
  check("evidenzia la z solo nel membro scelto", `${hlTok(hl.lhs)} = ${hlTok(hl.rhs)}`, "2x - y - 6 = [z]");
}
c = findConfronto(E(Z(0, 2, 0, 0), Z(0, 0, 3, 1)), E(Z(0, 2, 0, 0), Z(0, 0, -1, -1)));
check("3x3: da 2 a 1 variabile", c && show(c.result), "z + 3 = -z - 1");
check("3 righe risolte", String(isSystemSolved([E(Z(0, 1, 0, 0), 2), E(5, Z(1, 0, 0, 0)), E(Z(0, 0, 0, 1), -1)])), "true");
check("3 righe, una no", String(isSystemSolved([E(Z(0, 1, 0, 0), 2), E(5, Z(1, 0, 0, 0)), E(Z(0, 0, 0, 2), -1)])), "false");
// il blocco segnalato: x = 3y + 3 ; x = 3z + 12 ; y/2 - 7/2 = z  (righe a 2 variabili diverse)
{
  const rows = [E(Z(1, 0, 0, 0), Z(0, 3, 3, 0)), E(Z(1, 0, 0, 0), Z(0, 0, 12, 3)), E(Z(0, new Frac(1, 2), new Frac(-7, 2), 0), Z(0, 0, 0, 1))];
  c = findConfronto(rows[0], rows[1]);
  check("x = 3y + 3 / x = 3z + 12: via la x", c && show(c.result), "3y + 3 = 3z + 12");
  check("x = 3y + 3 / x = 3z + 12: si risolve", playthrough({ rows, solution: { x: 0, y: -1, z: -4 } }).problems.join(", "), "");
  // non si ricrea un'equazione gia' avuta (niente giri in tondo)
  const seen = new Set(rows.map(eqKey));
  seen.add(eqKey(E(Z(0, 3, 3, 0), Z(0, 0, 12, 3))));
  check("equazione della catena: niente confronto", String(findConfronto(rows[0], rows[1], seen)), "null");
}
// confronto a catena: x = .. ; x = .. ; x + 1 = ..  -> il terzo, corretto, confronta col tenuto
{
  let rows = [E(Z(1, 0, 0, 0), Z(0, 1, 1, 1)), E(Z(1, 0, 0, 0), Z(0, 2, 3, -1)), E(Z(1, 0, 1, 0), Z(0, -1, 2, 2))];
  const steps = [];
  rows = runRules(rows, 0, (r) => steps.push(`${r.type} ${r.i}-${r.j}`)).rows;
  check("catena: un confronto solo, senza disfarlo", steps.join(", "), "confronto 0-1");
  check("catena: risultato in alto", show(rows[0]), "y + z + 1 = 2y - z + 3");
  check("catena: un colpo altrove non lo disfa", String(nextRule(rows, 2)), "null");
  rows[2] = rows[2].apply(Op.SUB, 1);
  let rule = nextRule(rows, 2);
  check("catena: secondo confronto", rule && `${rule.type} ${rule.i}-${rule.j} ${show(rule.c.result)}`, "confronto 2-1 -y + 2z + 1 = y + z + 1");
}
// sostituzione in piu' righe
{
  let rows = [E(Z(0, 0, 0, 1), 2), E(Z(0, 1, 0, 0), Z(0, 0, 1, 1)), E(Z(1, 0, 0, 0), Z(0, 1, 0, 1))];
  let rule = nextRule(rows, 0);
  check("sostituzione: prima riga", rule && `${rule.type} ${rule.i}-${rule.j}`, "sub 0-1");
  rows = applyRule(rows, rule);
  rule = nextRule(rows, 1);
  check("sostituzione: poi la y", rule && `${rule.type} ${rule.i}-${rule.j}`, "sub 1-2");
}

// --- generatore: partite simulate (src/math/systemXY.js playthrough) ---
{
  for (let level = 1; level <= MAX_LEVEL; level++) {
    let bad = 0;
    let fallback = 0;
    let firstProblem = "";
    const N = level >= 5 ? 300 : 1000;
    for (let n = 0; n < N; n++) {
      const sys = generateSystem(level);
      if (!sys.fixes) { fallback++; continue; }
      const p = playthrough(sys).problems;
      // la soluzione dichiarata soddisfa le righe mostrate
      for (const r of sys.rows) if (!r.lhs.valueAt(sys.solution).equals(r.rhs.valueAt(sys.solution))) p.push(`soluzione sbagliata in ${show(r)}`);
      if (sys.rows.length !== LEVELS[level].n) p.push("numero di righe");
      if (p.length) { bad++; if (!firstProblem) firstProblem = `${sys.rows.map(show).join(" ; ")} -> ${p.join(", ")}`; }
    }
    check(`generatore liv ${level}`, `${bad} errori, ${fallback} ripieghi`, "0 errori, 0 ripieghi");
    if (firstProblem) console.log("    es.", firstProblem);
  }
  // i ripieghi stessi si risolvono
  for (const n of [2, 3]) {
    const fb = fallback(n);
    const p = playthrough(fb).problems;
    for (const r of fb.rows) if (!r.lhs.valueAt(fb.solution).equals(r.rhs.valueAt(fb.solution))) p.push(`soluzione sbagliata in ${show(r)}`);
    if (nextRule(fb.rows)) p.push("regola gia' pronta");
    check(`ripiego ${n}x${n}`, p.join(", "), "");
  }
}
// --- mai bloccati: colpi a caso (come il gioco, con le regole automatiche), poi da quello stato
//     il giocatore simulato deve arrivare alla soluzione ---
{
  const SHOTS = [];
  for (const op of [Op.ADD, Op.SUB, Op.MUL, Op.DIV]) for (const v of [-1, 2, 3, "x", "y", "z"]) SHOTS.push({ op, v });
  let stuck = 0;
  let first = "";
  for (let walk = 0; walk < 1000; walk++) {
    const level = [1, 2, 3, 4, 5][walk % 5];
    const sys = generateSystem(level);
    let rows = [...sys.rows];
    const steps = 1 + Math.floor(Math.random() * 30);
    for (let k = 0; k < steps; k++) {
      const i = Math.floor(Math.random() * rows.length);
      const sh = SHOTS[Math.floor(Math.random() * SHOTS.length)];
      if (rows.length === 2 && sh.v === "z") continue;
      const r = rows[i].apply(sh.op, sh.v);
      if (r.maxAbs() > 12 || [...r.lhs.coefs(), ...r.rhs.coefs()].some((q) => q.den > 6)) continue;
      rows[i] = r;
      const out = runRules(rows, i);
      rows = out.rows;
      if (out.loop) { stuck++; first ||= "regole in loop"; }
    }
    // numeri grandi permessi: li hanno fatti crescere i colpi a caso, non il generatore
    const p = playthrough({ rows, solution: sys.solution, maxCoef: 150 }).problems;
    if (p.length) { stuck++; if (!first) first = `${rows.map(show).join(" ; ")} -> ${p.join(", ")}`; }
  }
  // con colpi del tutto a caso si puo' finire, raramente, in un vicolo cieco vero: coefficienti
  // come 5 e 16 che con ×2, ×3, ÷2, ÷3 non si pareggiano mai. Si tollera fino all'1%
  check("quasi mai bloccati (1000 partite a caso)", stuck <= 10 ? "ok" : `${stuck} bloccate`, "ok");
  if (process.env.VERBOSE && first) console.log("    es.", first);
}

// esempi a video
for (let level = 1; level <= MAX_LEVEL; level++) {
  for (let k = 0; k < 2; k++) {
    const sys = generateSystem(level);
    const sol = Object.entries(sys.solution).map(([v, k]) => `${v} = ${k}`).join(", ");
    console.log(`   livello ${level}: { ${sys.rows.map(show).join(" ; ")} }  (${sol})`);
  }
}

console.log(fails ? `\n${fails} test falliti` : "\ntutti i test passati");
process.exit(fails ? 1 : 0);
