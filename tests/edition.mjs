// Versione itch: classifica e multiplayer non devono fare nessuna richiesta di rete.
// ?rank=send toglie il blocco delle prove in locale: qui deve bastare quello dell'edizione.
// La rete e' finta: anche se il blocco si rompe, alla classifica vera non arriva niente.
import assert from "node:assert";

let calls = 0;
globalThis.window = { location: { hostname: "localhost", search: "?edition=itch&rank=send" } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.fetch = async () => { calls++; throw new Error("rete finta"); };
globalThis.WebSocket = class { constructor() { calls++; } };

const { IS_ITCH, ONLINE } = await import("../src/config/edition.js");
const { sendScore, getTop, getPosition, MODE } = await import("../src/net/leaderboard.js");
const { default: Connection } = await import("../src/net/connection.js");
const { MODES } = await import("../src/ui/extraMenus.js").catch(() => ({ MODES: null }));

assert(IS_ITCH && !ONLINE);
assert.strictEqual(await sendScore("prova", MODE.SURVIVOR, { level: 3 }), false);
assert.strictEqual(await getTop(MODE.SURVIVOR, "level"), null);
assert.strictEqual(await getPosition(MODE.SURVIVOR, "level", 3), null);
assert.strictEqual(new Connection().status, "closed");
assert.strictEqual(calls, 0, "la versione itch ha provato a usare la rete");
if (MODES) assert(!MODES.some((m) => m.id === "powers" || m.id === "geometry"));

console.log("edition: ok");
