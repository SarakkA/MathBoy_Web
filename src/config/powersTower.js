// Potenze e radici, "difendi la torre": le ondate, tutte da regolare qui.
//
// speed: px/s della marcia. line: gli scheletri, dal primo della fila all'ultimo.
// slime: true e' uno slime, in fila con gli altri ma molto piu' veloce (pace in Marcher.js).
// Equazioni: makePowers in src/math/powers.js.
const PM = [1, 2, 3, 5, -1, -2, -3, -5];   // termini noti che vanno via con un colpo

export const TOWER_WAVES = [
  { // basta la radice: x² = 9 ... 3x² - 1 = 47
    speed: 20, line: [
      { p: 2, s: [2, 5] },
      { p: 2, s: [6, 9] },
      { p: 3, s: [2, 4] },
      { p: 2, s: [2, 7], d: PM },
      { p: 2, s: [2, 5], k: [2, 3], d: PM },
    ],
  },
  { // basta la potenza: √x = 3 ... 2√x + 1 = 9
    speed: 23, line: [
      { q: 2, s: [2, 5] },
      { q: 2, s: [6, 9] },
      { q: 3, s: [2, 4] },
      { q: 2, s: [2, 7], d: PM },
      { q: 2, s: [2, 6], k: [2, 3], d: PM },
    ],
  },
  { // tutte e due: bisogna scegliere l'arma. Cubi negativi, frazioni e i primi slime
    speed: 26, line: [
      { p: 3, s: [2, 4], neg: true },
      { q: 3, s: [2, 4] },
      { slime: true, p: 2, s: [2, 9] },
      { p: 2, s: [2, 8], k: [[1, 2]] },
      { q: 2, s: [2, 8], k: [[1, 2], [1, 3]] },
      { slime: true, q: 2, s: [2, 9] },
      { p: 3, s: [2, 3], k: [2, 3], d: PM },
    ],
  },
  { // due colpi di radice o potenza, x⁴ = 81 e √(x³) = 8, e le parentesi: (x - 2)³ = 27
    speed: 29, line: [
      { p: 4, s: [2, 3] },
      { p: 3, s: [2, 4], a: PM },
      { slime: true, q: 2, s: [2, 9] },
      { p: 3, q: 2, s: [2, 3] },
      { p: 2, s: [2, 7], a: PM },
      { slime: true, p: 2, s: [2, 9] },
      { p: 2, s: [2, 5], a: PM, k: [2, 3] },
    ],
  },
];
