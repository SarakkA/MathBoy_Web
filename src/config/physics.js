// Modalita' Fisica: le manche, ognuna coi suoi proiettili e le sue formule.
//
// Per aggiungere una formula basta una riga: "grandezza = fattori separati da spazi", con /
// per la frazione e ^2 per il quadrato. Deve usare solo lettere che sono tra i proiettili
// della manche; le lettere che si possono chiedere si ricavano da sole (formulaTargets).
// Al massimo 7 proiettili: di piu' non stanno nel selettore. tests/physics.mjs controlla tutto.
// Una lettera nuova che non sia latina va aggiunta ai font: CHARS in tools/make_formula_font.py.
import { Sym, PhysicsEquation, formulaTargets } from "../math/physics.js";

const bullets = (text) => text.split(" ").map((s) => (/^\d+$/.test(s) ? Number(s) : new Sym(s)));

export const ROUNDS = [
  { title: "web.physics_waves", values: bullets("v λ f T"), formulas: ["v = λ f", "T = 1 / f", "v = λ / T"] },
  { title: "web.physics_mechanics", values: bullets("s t v a F m p"), formulas: ["v = s / t", "a = v / t", "F = m a", "p = m v", "F = p / t"] },
  { title: "web.physics_heat", values: bullets("Q m c ΔT L C"), formulas: ["Q = m c ΔT", "Q = m L", "C = m c"] },
  { title: "web.physics_fluids", values: bullets("F S p m V ρ g"), formulas: ["p = F / S", "ρ = m / V", "F = m g", "F = ρ V g"] },
  { title: "web.physics_electricity", values: bullets("V R I P q t W"), formulas: ["V = R I", "P = V I", "I = q / t", "W = P t", "W = q V"] },
  { title: "web.physics_energy", values: bullets("E m g h v c 2"), formulas: ["E = m g h", "E = m v^2 / 2", "E = m c^2"] },
  { title: "web.physics_gravity", values: bullets("F G M m r g"), formulas: ["F = G M m / r^2", "g = G M / r^2", "F = m g"] },
];

function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** mazzo di una manche: next() da' la prossima equazione. Escono prima tutte le formule, poi si
 *  ricomincia; la stessa formula torna chiedendo una lettera diversa finche' ce ne sono */
export function physicsDeck(round) {
  let formulas = [];
  let last = null;
  const targets = new Map();
  return {
    next() {
      if (!formulas.length) {
        formulas = shuffle(round.formulas);
        // mai la stessa formula due volte di fila tra un giro e l'altro
        if (formulas.length > 1 && formulas[0] === last) formulas.push(formulas.shift());
      }
      last = formulas.shift();
      if (!targets.get(last)?.length) targets.set(last, shuffle(formulaTargets(last)));
      return PhysicsEquation.parse(last, targets.get(last).pop(), round.values);
    },
  };
}
