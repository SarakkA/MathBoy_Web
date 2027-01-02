// Classifica online su Firestore, la stessa del gioco desktop
// (MathBoy2/src/utils/firebase.py, FirebaseLeaderboard): raccolta "scores",
// un documento per partita con name, mode, createdAt e le statistiche della modalita'.
// I gruppi (RANK_GROUP, per ora solo itch) hanno una raccolta "scores" ciascuno, dentro
// groups/<gruppo>: stesso nome, quindi valgono gli stessi indici composti.
//
// Solo REST con fetch, niente SDK Firebase: niente CDN (le reti scolastiche spesso
// li bloccano) e niente dipendenze. Chi puo' scrivere cosa lo decidono le regole
// (MathBoy2/tools/firestore.rules): solo aggiunte, con campi e limiti controllati.
// Il project ID non e' un segreto: sta in ogni client, desktop compreso.

import { RANKING, RANK_GROUP } from "../config/edition.js";

const PROJECT_ID = "mathboy2-38ef3";
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents${RANK_GROUP ? `/groups/${RANK_GROUP}` : ""}`;
const TIMEOUT_MS = 5000;
// Le letture si pagano a documento: una classifica letta resta buona 10 minuti, anche
// ricaricando la pagina (localStorage). I propri punteggi ci entrano subito (sendScore),
// quelli degli altri giocatori si vedono con al massimo 10 minuti di ritardo.
const CACHE_TTL_MS = 10 * 60 * 1000;
// oltre il TTL una classifica si rilegge, ma resta da mostrare se Firestore non risponde
const CACHE_KEEP_MS = 24 * 60 * 60 * 1000;
const STORAGE_KEY = `mathboy.rankCache2${RANK_GROUP ? `.${RANK_GROUP}` : ""}`; // 2: un giocatore per riga
// In classifica ogni giocatore compare una volta, col risultato migliore: nel database pero'
// possono esserci suoi punteggi piu' bassi (partite vecchie, desktop). Si leggono i primi
// PAGE documenti e si va avanti solo se tolti i doppioni non bastano.
const PAGE = 24;
const MAX_PAGES = 4;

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

/** chi ha fatto il punteggio: il nome, in coop i due nomi della squadra */
const playerOf = (r) => (r.mate == null ? String(r.name) : `${r.name}\n${r.mate}`);

/** a e' strettamente meglio di b? A pari merito sul primo campo decide `then`, se c'e' */
function isBetter(a, b, field, dir, then) {
  const beats = (f, d) => (d === "ASCENDING" ? a[f] < b[f] : a[f] > b[f]);
  return beats(field, dir) || Boolean(then && a[field] === b[field] && beats(then[0], then[1]));
}

// (mode|field|dir|thenField|thenDir) -> { time, rows, extra, complete }: non si interroga il db a ogni apertura.
// Copia in memoria di quella salvata nel browser (se il browser non la permette,
// per esempio in navigazione privata su alcuni browser, resta solo in memoria).
// rows: un punteggio per giocatore; extra: doppioni scartati; complete: letta fino in fondo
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
 *  al posto di quello vecchio dello stesso giocatore: niente rilettura per vederlo */
function insertIntoCache(mode, row) {
  for (const [key, entry] of cache) {
    const [m, field, dir, thenField, thenDir] = key.split("|");
    if (m !== mode || typeof row[field] !== "number") continue;
    const better = (a, b) => isBetter(a, b, field, dir, thenField && [thenField, thenDir]);
    const old = entry.rows.find((x) => playerOf(x) === playerOf(row));
    if (old && !better(row, old)) continue;
    const rows = entry.rows.filter((x) => x !== old);
    const i = rows.findIndex((x) => better(row, x));
    // peggio di tutti quelli letti: si sa dove va solo se la classifica e' completa
    if (i < 0 && !entry.complete) continue;
    rows.splice(i < 0 ? rows.length : i, 0, row);
    entry.rows = rows;
    if (old) entry.extra++; // il vecchio resta nel database
  }
  saveCache();
}

async function post(url, body) {
  if (!RANKING) throw new Error("classifica spenta in questa edizione");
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

const fieldFilter = (path, op, value) => ({ fieldFilter: { field: { fieldPath: path }, op, value } });
const readRow = (doc) => Object.fromEntries(Object.entries(doc.fields || {}).map(([k, v]) => [k, fromValue(v)]));

/** true se nel database c'e' gia' un punteggio dello stesso giocatore almeno altrettanto buono.
 *  Si chiede al database e non al browser: vale anche cambiando computer o se la classifica
 *  viene svuotata. Di solito costa 1-2 letture. Due uguaglianze: non serve un indice composto. */
async function alreadyBeaten(row, { field, dir = "DESCENDING", then }) {
  const items = await post(`${BASE}:runQuery`, {
    structuredQuery: {
      from: [{ collectionId: "scores" }],
      where: { compositeFilter: { op: "AND", filters: ["mode", "name"].map((k) => fieldFilter(k, "EQUAL", toValue(row[k]))) } },
      limit: 50,
    },
  });
  return items.filter((it) => it.document).map((it) => readRow(it.document))
    // i record vecchi senza un campo dell'ordinamento in classifica non compaiono
    .some((old) => playerOf(old) === playerOf(row) && typeof old[field] === "number"
      && (!then || typeof old[then[0]] === "number") && !isBetter(row, old, field, dir, then));
}

/** Invia il punteggio di una partita. Non lancia mai: se la rete o le regole
 *  lo rifiutano, la partita va avanti lo stesso. Ritorna com'e' andata: "saved", "beaten"
 *  (in classifica c'e' gia' un suo risultato almeno altrettanto buono), "local" (prova in
 *  locale, non inviato), "failed" (rete o regole) oppure "off" (classifica spenta).
 *  `id`: ID fisso del documento. Serve quando la stessa partita la inviano piu' client
 *  (coop: tutti e due i giocatori): il primo la crea, gli altri ricevono 409 (esiste gia')
 *  e le regole non permettono di sovrascriverla.
 *  `ranking` = { field, dir, then }, l'ordine della classifica: se c'e', si scrive solo un
 *  risultato migliore di quelli gia' salvati dallo stesso giocatore (altrimenti ritorna "beaten"). */
export async function sendScore(name, mode, stats, { id, ranking } = {}) {
  if (!RANKING || !name) return "off";
  if (LOCAL_TEST) {
    console.info(`Classifica (test in locale, non inviato): ${mode}`, stats);
    return "local";
  }
  if (ranking) {
    try {
      if (await alreadyBeaten({ name, mode, ...stats }, ranking)) return "beaten";
    } catch { /* nel dubbio si invia: i doppioni li toglie comunque la lettura */ }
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
      return "failed";
    }
  }
  insertIntoCache(mode, { name, mode, ...stats });
  return "saved";
}

/** Classifica di una modalita' senza doppioni, dalla cache o da Firestore.
 *  Ritorna { rows, extra, complete } con almeno `want` giocatori (se ci sono), oppure null. */
async function loadBoard(mode, field, dir, then, want) {
  const key = [mode, field, dir, ...(then ? then.slice(0, 2) : [])].join("|");
  const cached = cache.get(key);
  const enough = (b) => b.complete || b.rows.length >= want;
  if (cached && enough(cached) && Date.now() - cached.time < CACHE_TTL_MS) return cached;

  const orderBy = [{ field: { fieldPath: field }, direction: dir }];
  if (then) orderBy.push({ field: { fieldPath: then[0] }, direction: then[1] });
  // l'ID per ultimo: chi e' a pari merito a cavallo di due pagine non si perde
  orderBy.push({ field: { fieldPath: "__name__" }, direction: orderBy[orderBy.length - 1].direction });
  const board = { time: Date.now(), rows: [], extra: 0, complete: false };
  const seen = new Set();
  let startAt;
  try {
    for (let page = 0; page < MAX_PAGES && !enough(board); page++) {
      const items = await post(`${BASE}:runQuery`, {
        structuredQuery: {
          from: [{ collectionId: "scores" }],
          where: fieldFilter("mode", "EQUAL", { stringValue: mode }),
          orderBy,
          limit: PAGE,
          ...(startAt && { startAt }),
        },
      });
      const docs = items.filter((it) => it.document).map((it) => it.document);
      for (const doc of docs) {
        const row = readRow(doc);
        // arrivano dal migliore al peggiore: il primo di ogni giocatore e' il suo record
        if (seen.has(playerOf(row))) { board.extra++; continue; }
        seen.add(playerOf(row));
        board.rows.push(row);
      }
      board.complete = docs.length < PAGE;
      const last = docs[docs.length - 1];
      if (last) {
        const values = orderBy.slice(0, -1).map((o) => last.fields[o.field.fieldPath]);
        startAt = { before: false, values: [...values, { referenceValue: last.name }] };
      }
    }
  } catch (e) {
    console.warn(`Classifica ${mode} non raggiungibile (${e.message || e})`);
    return cached || null; // meglio dati vecchi che niente
  }
  cache.set(key, board);
  saveCache();
  return board;
}

/** I migliori `limit` giocatori di una modalita', ognuno col suo punteggio migliore, ordinati
 *  per `field` e, a pari merito, per `then` = [campo, verso] se c'e' (serve un indice composto
 *  con tutti e due). Ritorna un array di oggetti { name, mode, seconds, ... }, oppure null se
 *  la classifica non e' raggiungibile e non c'e' niente in cache.
 *  Attenzione: Firestore esclude i documenti a cui manca un campo dell'ordinamento. */
export async function getTop(mode, field, dir = "DESCENDING", limit = 8, then = null) {
  if (!RANKING) return null;
  const board = await loadBoard(mode, field, dir, then, limit);
  return board && board.rows.slice(0, limit);
}

/** Posizione in classifica (1 = primo) di `player` = { name, mate? } dopo aver fatto `value`:
 *  quanti altri giocatori hanno un record strettamente migliore, piu' uno. Se il suo record e'
 *  piu' alto della partita appena finita conta quello, come nella tabella. Funziona sia se il
 *  punteggio e' gia' stato salvato sia se no. null se la classifica non e' raggiungibile.
 *
 *  Di solito bastano le righe gia' lette per la tabella (le stesse in cache). Chi sta piu' in
 *  basso si conta su Firestore senza scaricare niente (count: 1 lettura ogni 1000 documenti),
 *  togliendo i doppioni gia' visti.
 *
 *  `then` = [campo, verso, valore]: spareggio, come in getTop. */
export async function getPosition(mode, field, value, dir = "DESCENDING", then = null, player = null) {
  if (!RANKING) return null;
  const finite = (v) => typeof v === "number" && Number.isFinite(v);
  if (!finite(value) || (then && !finite(then[2]))) return null;
  const board = await loadBoard(mode, field, dir, then, 8);
  if (!board) return null;
  let mine = { [field]: value, ...(then && { [then[0]]: then[2] }) };
  const others = board.rows.filter((r) => !player || playerOf(r) !== playerOf(player));
  const record = board.rows.find((r) => !others.includes(r));
  if (record && isBetter(record, mine, field, dir, then)) mine = record;
  const ahead = others.filter((r) => isBetter(r, mine, field, dir, then)).length;
  if (board.complete || ahead < others.length) return ahead + 1;

  // sotto tutti quelli letti: contano i punteggi migliori, meno i doppioni
  const beyond = (d) => (d === "ASCENDING" ? "LESS_THAN" : "GREATER_THAN");
  const count = async (path, d, filters) => {
    const query = {
      structuredAggregationQuery: {
        structuredQuery: {
          from: [{ collectionId: "scores" }],
          where: { compositeFilter: { op: "AND", filters: [fieldFilter("mode", "EQUAL", { stringValue: mode }), ...filters] } },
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
      count(field, dir, [fieldFilter(field, beyond(dir), toValue(mine[field]))]),
      then ? count(then[0], then[1], [fieldFilter(field, "EQUAL", toValue(mine[field])), fieldFilter(then[0], beyond(then[1]), toValue(mine[then[0]]))]) : 0,
    ]);
    return Math.max(ahead, counts[0] + counts[1] - board.extra) + 1;
  } catch (e) {
    // se manca un indice, Firestore lo dice qui con il link per crearlo
    console.warn(`Classifica ${mode}: posizione non disponibile (${e.message || e})`);
    return null;
  }
}
