// Classifica: un giocatore per riga e solo record migliorati. Firestore e' finto (in memoria).
import assert from "node:assert";

let docs = [];
let log = [];
let down = false;
const num = (v) => Number(v.integerValue ?? v.doubleValue);
const val = (v) => (v.stringValue !== undefined ? v.stringValue : v.referenceValue ?? num(v));
const get = (d, path) => (path === "__name__" ? d.name : d.fields[path] && val(d.fields[path]));
const matches = (d, w) => (w.compositeFilter ? w.compositeFilter.filters : [w]).every(({ fieldFilter: f }) => {
  const a = get(d, f.field.fieldPath);
  const b = val(f.value);
  return a !== undefined && (f.op === "EQUAL" ? a === b : f.op === "LESS_THAN" ? a < b : a > b);
});
const order = (orderBy) => (a, b) => {
  for (const o of orderBy) {
    const x = get(a, o.field.fieldPath), y = get(b, o.field.fieldPath);
    if (x !== y) return (x < y ? -1 : 1) * (o.direction === "ASCENDING" ? 1 : -1);
  }
  return 0;
};
const run = (q) => {
  let out = docs.filter((d) => matches(d, q.where) && (q.orderBy || []).every((o) => get(d, o.field.fieldPath) !== undefined));
  if (q.orderBy) out.sort(order(q.orderBy));
  if (q.startAt) {
    const at = { name: q.startAt.values.at(-1).referenceValue, fields: Object.fromEntries(q.orderBy.slice(0, -1).map((o, i) => [o.field.fieldPath, q.startAt.values[i]])) };
    out = out.filter((d) => order(q.orderBy)(d, at) > 0);
  }
  return out.slice(0, q.limit ?? Infinity);
};
const add = (fields, id = `d${String(docs.length).padStart(4, "0")}`) => docs.push({ name: `x/scores/${id}`, fields });
globalThis.window = { location: { hostname: "sarakka.github.io", search: "" } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
console.warn = () => {};
globalThis.fetch = async (url, { body }) => {
  if (down) throw new Error("rete giu'");
  const b = JSON.parse(body);
  const ok = (j) => ({ ok: true, json: async () => j });
  if (url.endsWith(":runQuery")) {
    log.push("read");
    const found = run(b.structuredQuery);
    return ok(found.length ? found.map((document) => ({ document })) : [{ readTime: "" }]);
  }
  if (url.endsWith(":runAggregationQuery")) {
    log.push("count");
    const n = run(b.structuredAggregationQuery.structuredQuery).length;
    return ok([{ result: { aggregateFields: { better: { integerValue: String(n) } } } }]);
  }
  const id = new URL(url).searchParams.get("documentId");
  if (id && docs.some((d) => d.name.endsWith(`/${id}`))) return { ok: false, status: 409 };
  log.push("write");
  add(b.fields, id || undefined);
  return ok({});
};
const { sendScore, getTop, getPosition, MODE } = await import("../src/net/leaderboard.js");
const old = (name, mode, stats) => add({ name: { stringValue: name }, mode: { stringValue: mode },
  ...Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, typeof v === "string" ? { stringValue: v } : { integerValue: String(v) }])) });
const writes = () => log.filter((x) => x === "write").length;

// doppioni gia' nel database: resta il migliore; a pari voto decide il tempo
const Z = { field: "grade", dir: "DESCENDING", then: ["seconds", "ASCENDING"] };
const topZ = () => getTop(MODE.Z, Z.field, Z.dir, 8, Z.then);
old("Ada", MODE.Z, { grade: 8, seconds: 100 });
old("Ada", MODE.Z, { grade: 8, seconds: 80 });
old("Ada", MODE.Z, { grade: 6, seconds: 20 });
old("Bob", MODE.Z, { grade: 8, seconds: 90 });
const view = (rows) => rows.map((r) => `${r.name} ${r.grade} ${r.seconds}`);
assert.deepStrictEqual(view(await topZ()), ["Ada 8 80", "Bob 8 90"]);

// peggio o uguale: non si scrive. Meglio: si scrive e sostituisce la riga in cache
assert.strictEqual(await sendScore("Bob", MODE.Z, { grade: 8, seconds: 90 }, { ranking: Z }), "beaten");
assert.strictEqual(await sendScore("Bob", MODE.Z, { grade: 7, seconds: 10 }, { ranking: Z }), "beaten");
assert.strictEqual(writes(), 0);
assert.strictEqual(await sendScore("Bob", MODE.Z, { grade: 8, seconds: 70 }, { ranking: Z }), "saved");
log = [];
assert.deepStrictEqual(view(await topZ()), ["Bob 8 70", "Ada 8 80"]);
assert.deepStrictEqual(log, [], "la classifica in cache non si rilegge");

// posizione: conta i giocatori, non i punteggi, e vale il record se la partita e' andata peggio
const pos = (name, g, s) => getPosition(MODE.Z, "grade", g, "DESCENDING", ["seconds", "ASCENDING", s], { name });
assert.strictEqual(await pos("Cleo", 6, 50), 3);
assert.strictEqual(await pos("Ada", 5, 300), 2);
assert.strictEqual(await pos("Ada", 9, 300), 1);

// tempo (crescente), e lo stesso nome in un'altra modalita' non c'entra
const S = { field: "seconds", dir: "ASCENDING" };
assert.strictEqual(await sendScore("Bob", MODE.SYSTEMS, { seconds: 200 }, { ranking: S }), "saved");
assert.strictEqual(await sendScore("Bob", MODE.SYSTEMS, { seconds: 250 }, { ranking: S }), "beaten");
assert.strictEqual(await sendScore("Bob", MODE.SYSTEMS, { seconds: 150 }, { ranking: S }), "saved");

// coop: conta la coppia. Con un altro compagno e' un'altra squadra
const C = { field: "teamKills" };
assert.strictEqual(await sendScore("Ada", MODE.COOP, { mate: "Bob", teamKills: 10 }, { id: "c1", ranking: C }), "saved");
assert.strictEqual(await sendScore("Ada", MODE.COOP, { mate: "Bob", teamKills: 10 }, { id: "c1", ranking: C }), "beaten");
assert.strictEqual(await sendScore("Ada", MODE.COOP, { mate: "Cleo", teamKills: 5 }, { id: "c2", ranking: C }), "saved");
assert.strictEqual((await getTop(MODE.COOP, "teamKills")).length, 2);

// uno che riempie la prima pagina non nasconde gli altri; pari merito a cavallo di due pagine
for (let i = 0; i < 30; i++) old("Max", MODE.SURVIVOR, { level: 50 });
for (let i = 0; i < 40; i++) old(`P${i}`, MODE.SURVIVOR, { level: 20 });
old("Ultimo", MODE.SURVIVOR, { level: 3 });
const surv = await getTop(MODE.SURVIVOR, "level");
assert.strictEqual(surv.length, 8);
assert.strictEqual(new Set(surv.map((r) => r.name)).size, 8);
assert.strictEqual(surv[0].name, "Max");
log = [];
assert.strictEqual(await getPosition(MODE.SURVIVOR, "level", 3, "DESCENDING", null, { name: "Ultimo" }), 42);
assert.deepStrictEqual(log, ["count"]);

// rete giu': niente errori
down = true;
assert.strictEqual(await sendScore("Zoe", MODE.QX, { grade: 7, seconds: 9 }, { ranking: Z }), "failed");
assert.strictEqual(await getTop(MODE.QX, "grade"), null);
assert.strictEqual(await getPosition(MODE.QX, "grade", 7), null);
console.log("leaderboard: ok");
