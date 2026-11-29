// Classifica online su Firestore, la stessa del gioco desktop
// (MathBoy2/src/utils/firebase.py, FirebaseLeaderboard): raccolta "scores",
// un documento per partita con name, mode, createdAt e le statistiche della modalita'.
//
// Solo REST con fetch, niente SDK Firebase: niente CDN (le reti scolastiche spesso
// li bloccano) e niente dipendenze. Chi puo' scrivere cosa lo decidono le regole
// (MathBoy2/tools/firestore.rules): solo aggiunte, con campi e limiti controllati.
// Il project ID non e' un segreto: sta in ogni client, desktop compreso.

const PROJECT_ID = "mathboy2-38ef3";
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const TIMEOUT_MS = 5000;
const CACHE_TTL_MS = 30000;

/** nomi delle modalita' su Firestore: chiavi condivise col desktop, MAI tradurle */
export const MODE = {
  Z: "Mondo Z",
  Q: "Mondo Q",
  ZX: "Mondo ZX",
  QX: "Mondo QX",
  EQ: "Mondo EQ",
  SURVIVOR: "Survivor",
  PARAMETRIC: "Letterale",
  ONE_MINUTE: "1 Minute",
};

// (mode|field|dir|limit) -> { time, rows }: non si interroga il db a ogni apertura
const cache = new Map();

async function post(url, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Le regole controllano i tipi (isInt / isNum): gli interi vanno come integerValue,
// il resto dei numeri come doubleValue (il voto 7.5).
function toValue(v) {
  if (typeof v === "string") return { stringValue: v };
  if (Number.isInteger(v)) return { integerValue: String(v) };
  if (typeof v === "number") return { doubleValue: v };
  return { stringValue: String(v) };
}

function fromValue(v) {
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  return null;
}

// Provando il gioco in locale (localhost) i punteggi NON si inviano, per non riempire la
// classifica vera di partite di prova; la lettura invece funziona. ?rank=send li invia lo stesso.
export const LOCAL_TEST = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)
  && new URLSearchParams(window.location.search).get("rank") !== "send";

/** Invia il punteggio di una partita. Non lancia mai: se la rete o le regole
 *  lo rifiutano, la partita va avanti lo stesso. Ritorna true se e' stato salvato. */
export async function sendScore(name, mode, stats) {
  if (!name) return false;
  if (LOCAL_TEST) {
    console.info(`Classifica (test in locale, non inviato): ${mode}`, stats);
    return false;
  }
  const fields = {
    name: toValue(name),
    mode: toValue(mode),
    // ora del computer: le regole la rifiutano se e' sballata di piu' di 10 minuti
    createdAt: { timestampValue: new Date().toISOString() },
  };
  for (const [k, v] of Object.entries(stats)) fields[k] = toValue(v);
  try {
    await post(`${BASE}/scores`, { fields });
  } catch (e) {
    console.warn(`Classifica: punteggio ${mode} non inviato (${e.message || e})`);
    return false;
  }
  for (const key of cache.keys()) if (key.startsWith(`${mode}|`)) cache.delete(key);
  return true;
}

/** I migliori `limit` punteggi di una modalita', ordinati per `field`.
 *  Ritorna un array di oggetti { name, mode, seconds, ... }, oppure null se la
 *  classifica non e' raggiungibile e non c'e' niente in cache. */
export async function getTop(mode, field, dir = "DESCENDING", limit = 8) {
  const key = `${mode}|${field}|${dir}|${limit}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.time < CACHE_TTL_MS) return cached.rows;

  const query = {
    structuredQuery: {
      from: [{ collectionId: "scores" }],
      where: { fieldFilter: { field: { fieldPath: "mode" }, op: "EQUAL", value: { stringValue: mode } } },
      orderBy: [{ field: { fieldPath: field }, direction: dir }],
      limit,
    },
  };
  let rows;
  try {
    const items = await post(`${BASE}:runQuery`, query);
    rows = items
      .filter((it) => it.document)
      .map((it) => Object.fromEntries(Object.entries(it.document.fields || {}).map(([k, v]) => [k, fromValue(v)])));
  } catch (e) {
    console.warn(`Classifica ${mode} non raggiungibile (${e.message || e})`);
    return cached ? cached.rows : null; // meglio dati vecchi che niente
  }
  cache.set(key, { time: Date.now(), rows });
  return rows;
}

const POSITION_DEPTH = 50; // oltre il 50° posto non si dice la posizione

/** Posizione che `value` occupa nella classifica di `mode` (1 = primo): quanti punteggi
 *  sono strettamente migliori, piu' uno. Funziona sia se il punteggio e' gia' stato salvato
 *  sia se no (i pari merito non contano). null se fuori dai primi 50 o classifica non raggiungibile. */
export async function getPosition(mode, field, value, dir = "DESCENDING") {
  const rows = await getTop(mode, field, dir, POSITION_DEPTH);
  if (!rows) return null;
  const better = rows.filter((r) => (dir === "ASCENDING" ? r[field] < value : r[field] > value)).length;
  if (better >= POSITION_DEPTH) return null;
  return better + 1;
}
