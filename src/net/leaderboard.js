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
// Le letture si pagano a documento: una classifica letta resta buona 10 minuti, anche
// ricaricando la pagina (localStorage). I propri punteggi ci entrano subito (sendScore),
// quelli degli altri giocatori si vedono con al massimo 10 minuti di ritardo.
const CACHE_TTL_MS = 10 * 60 * 1000;
// oltre il TTL una classifica si rilegge, ma resta da mostrare se Firestore non risponde
const CACHE_KEEP_MS = 24 * 60 * 60 * 1000;
const STORAGE_KEY = "mathboy.rankCache";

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

// (mode|field|dir|limit) -> { time, rows }: non si interroga il db a ogni apertura.
// Copia in memoria di quella salvata nel browser (se il browser non la permette,
// per esempio in navigazione privata su alcuni browser, resta solo in memoria)
const cache = loadCache();

function loadCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    const now = Date.now();
    return new Map(Object.entries(saved).filter(([, e]) => e && Array.isArray(e.rows) && now - e.time < CACHE_KEEP_MS));
  } catch {
    return new Map();
  }
}

function saveCache() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(cache)));
  } catch { /* storage pieno o non disponibile: resta la cache in memoria */ }
}

/** il punteggio appena salvato entra nelle classifiche gia' in cache di quella modalita',
 *  al suo posto: niente rilettura per vederlo */
function insertIntoCache(mode, row) {
  for (const [key, entry] of cache) {
    const [m, field, dir, limit] = key.split("|");
    if (m !== mode || typeof row[field] !== "number") continue;
    const better = (a, b) => (dir === "ASCENDING" ? a[field] < b[field] : a[field] > b[field]);
    const rows = entry.rows.slice();
    let i = rows.findIndex((r) => better(row, r));
    if (i < 0) i = rows.length;
    rows.splice(i, 0, row);
    entry.rows = rows.slice(0, Number(limit));
  }
  saveCache();
}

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
  insertIntoCache(mode, { name, mode, ...stats });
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
  saveCache();
  return rows;
}

/** Posizione che `value` occupa nella classifica di `mode` (1 = primo): quanti punteggi
 *  sono strettamente migliori, piu' uno. Funziona sia se il punteggio e' gia' stato salvato
 *  sia se no (i pari merito non contano). null se la classifica non e' raggiungibile.
 *
 *  Non scarica i punteggi: chiede a Firestore solo il conteggio (count), che costa
 *  1 lettura ogni 1000 documenti contati, cioe' in pratica 1 a partita. */
export async function getPosition(mode, field, value, dir = "DESCENDING") {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const filter = (path, op, v) => ({ fieldFilter: { field: { fieldPath: path }, op, value: v } });
  const query = {
    structuredAggregationQuery: {
      structuredQuery: {
        from: [{ collectionId: "scores" }],
        where: {
          compositeFilter: {
            op: "AND",
            filters: [
              filter("mode", "EQUAL", { stringValue: mode }),
              filter(field, dir === "ASCENDING" ? "LESS_THAN" : "GREATER_THAN", toValue(value)),
            ],
          },
        },
      },
      aggregations: [{ alias: "better", count: {} }],
    },
  };
  try {
    const items = await post(`${BASE}:runAggregationQuery`, query);
    const n = items?.[0]?.result?.aggregateFields?.better;
    if (!n) throw new Error("risposta senza conteggio");
    return Number(fromValue(n)) + 1;
  } catch (e) {
    // se manca un indice, Firestore lo dice qui con il link per crearlo
    console.warn(`Classifica ${mode}: posizione non disponibile (${e.message || e})`);
    return null;
  }
}
