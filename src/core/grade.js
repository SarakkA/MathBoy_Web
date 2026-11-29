// Precisione e voto di fine mondo (game_manager.py compute_accuracy, compute_grade).
// Le regole di Firestore li richiedono per i punteggi della campagna.

// s, PAR_TIMES di game_manager.py (120 per tutti i mondi); sul web Eqz ha in piu' la stanza del boss
const PAR_TIMES = { EQ: 180 };
const PAR_TIME = 120;

/** colpi minimi teorici / colpi sparati, in percentuale; massimo 100 */
export function computeAccuracy(run) {
  const fired = run.bulletsFired || 0;
  if (fired <= 0) return 100;
  return Math.min(100, Math.round((100 * (run.bulletsRequired || 0)) / fired));
}

/** voto da 4 a 10 a mezzi punti (6 = sufficienza): 40% tempo, 40% monete raccolte
 *  su quelle comparse, 20% precisione */
export function computeGrade(run) {
  const t = run.runTime || 0;
  const par = PAR_TIMES[run.world] ?? PAR_TIME;
  let timeScore;
  if (t <= 0.6 * par) timeScore = 1;
  else if (t >= 2 * par) timeScore = 0;
  else timeScore = (2 * par - t) / (1.4 * par);

  const spawned = run.coinsSpawned || 0;
  const coinScore = spawned > 0 ? Math.min(1, (run.score || 0) / spawned) : 1;
  const accScore = computeAccuracy(run) / 100;

  const c = 0.4 * timeScore + 0.4 * coinScore + 0.2 * accScore;
  // spezzata: una partita media (0.825) vale 7; le monete piene sono facili e gonfierebbero il voto
  let raw;
  if (c <= 0.15) raw = 4;
  else if (c <= 0.825) raw = 4 + (3 * (c - 0.15)) / 0.675;
  else raw = 7 + (3 * (c - 0.825)) / 0.175;
  return Math.max(4, Math.min(10, Math.floor(raw * 2 + 0.5) / 2));
}
