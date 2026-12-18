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
  // solo web (il desktop non le ha)
  SYSTEMS: "Sistemi",
  COOP: "Coop",
  MIRROR: "Specchio",
  PHYSICS: "Fisica", // modalita' messa da parte: fuori da menu e classifiche
};

// (mode|field|dir|limit|thenField|thenDir) -> { time, rows }: non si interroga il db a ogni apertura.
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
    const [m, field, dir, limit, thenField, thenDir] = key.split("|");
    if (m !== mode || typeof row[field] !== "number") continue;
    const beats = (a, b, f, d) => (d === "ASCENDING" ? a[f] < b[f] : a[f] > b[f]);
    // a pari merito sul primo campo decide il secondo, se c'e'
    const better = (a, b) => beats(a, b, field, dir)
      || (thenField && a[field] === b[field] && beats(a, b, thenField, thenDir));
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
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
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
 *  lo rifiutano, la partita va avanti lo stesso. Ritorna true se e' stato salvato.
 *  `id`: ID fisso del documento. Serve quando la stessa partita la inviano piu' client
 *  (coop: tutti e due i giocatori): il primo la crea, gli altri ricevono 409 (esiste gia')
 *  e le regole non permettono di sovrascriverla. */
export async function sendScore(name, mode, stats, { id } = {}) {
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
  const url = id ? `${BASE}/scores?documentId=${encodeURIComponent(id)}` : `${BASE}/scores`;
  try {
    await post(url, { fields });
  } catch (e) {
    // gia' salvata da un altro client: per chi guarda e' come averla salvata
    if (!(id && e.status === 409)) {
      console.warn(`Classifica: punteggio ${mode} non inviato (${e.message || e})`);
      return false;
    }
  }
  insertIntoCache(mode, { name, mode, ...stats });
  return true;
}

/** I migliori `limit` punteggi di una modalita', ordinati per `field` e, a pari merito,
 *  per `then` = [campo, verso] se c'e' (serve un indice composto con tutti e due).
 *  Ritorna un array di oggetti { name, mode, seconds, ... }, oppure null se la
 *  classifica non e' raggiungibile e non c'e' niente in cache.
 *  Attenzione: Firestore esclude i documenti a cui manca un campo dell'ordinamento. */
export async function getTop(mode, field, dir = "DESCENDING", limit = 8, then = null) {
  const key = then ? `${mode}|${field}|${dir}|${limit}|${then[0]}|${then[1]}` : `${mode}|${field}|${dir}|${limit}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.time < CACHE_TTL_MS) return cached.rows;

  const orderBy = [{ field: { fieldPath: field }, direction: dir }];
  if (then) orderBy.push({ field: { fieldPath: then[0] }, direction: then[1] });
  const query = {
    structuredQuery: {
      from: [{ collectionId: "scores" }],
      where: { fieldFilter: { field: { fieldPath: "mode" }, op: "EQUAL", value: { stringValue: mode } } },
      orderBy,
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
 *  1 lettura ogni 1000 documenti contati, cioe' in pratica 1 a partita.
 *
 *  `then` = [campo, verso, valore]: spareggio, come in getTop. Si aggiungono i pari merito
 *  sul primo campo che sono strettamente migliori sul secondo (un secondo conteggio). */
export async function getPosition(mode, field, value, dir = "DESCENDING", then = null) {
  const finite = (v) => typeof v === "number" && Number.isFinite(v);
  if (!finite(value) || (then && !finite(then[2]))) return null;
  const filter = (path, op, v) => ({ fieldFilter: { field: { fieldPath: path }, op, value: v } });
  const beyond = (d) => (d === "ASCENDING" ? "LESS_THAN" : "GREATER_THAN");
  const count = async (path, d, filters) => {
    const query = {
      structuredAggregationQuery: {
        structuredQuery: {
          from: [{ collectionId: "scores" }],
          where: { compositeFilter: { op: "AND", filters: [filter("mode", "EQUAL", { stringValue: mode }), ...filters] } },
          // l'ordine della classifica: senza, Firestore cerca un indice crescente che non c'e'
          orderBy: [{ field: { fieldPath: path }, direction: d }],
        },
        aggregations: [{ alias: "better", count: {} }],
      },
    };
    const items = await post(`${BASE}:runAggregationQuery`, query);
    const n = items?.[0]?.result?.aggregateFields?.better;
    if (!n) throw new Error("risposta senza conteggio");
    return Number(fromValue(n));
  };
  try {
    const counts = await Promise.all([
      count(field, dir, [filter(field, beyond(dir), toValue(value))]),
      then ? count(then[0], then[1], [filter(field, "EQUAL", toValue(value)), filter(then[0], beyond(then[1]), toValue(then[2]))]) : 0,
    ]);
    return counts[0] + counts[1] + 1;
  } catch (e) {
    // se manca un indice, Firestore lo dice qui con il link per crearlo
    console.warn(`Classifica ${mode}: posizione non disponibile (${e.message || e})`);
    return null;
  }
}
