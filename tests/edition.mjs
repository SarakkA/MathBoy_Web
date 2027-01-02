// Versione itch: classifica, multiplayer (beta) e tutte le modalita' extra accesi.
// ?rank=send toglie il blocco delle prove in locale. La rete e' finta: alla classifica vera
// non arriva niente.
import assert from "node:assert";

const urls = [];
let sockets = 0;
globalThis.window = { location: { hostname: "localhost", search: "?edition=itch&rank=send" } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.fetch = async (url) => { urls.push(String(url)); throw new Error("rete finta"); };
globalThis.WebSocket = class { constructor() { sockets++; } };

const { IS_ITCH, ONLINE, RANKING } = await import("../src/config/edition.js");
const { sendScore, getTop, getPosition, MODE } = await import("../src/net/leaderboard.js");
const { default: Connection } = await import("../src/net/connection.js");
const { MODES } = await import("../src/ui/extraMenus.js").catch(() => ({ MODES: null }));

assert(IS_ITCH && ONLINE && RANKING);
assert.strictEqual(await sendScore("prova", MODE.SURVIVOR, { level: 3 }), "failed");
assert.strictEqual(await getTop(MODE.SURVIVOR, "level"), null);
assert.strictEqual(await getPosition(MODE.SURVIVOR, "level", 3), null);
assert(urls.length > 0, "la classifica della versione itch non prova nemmeno a usare la rete");
// la classifica di itch e' separata da quella degli studenti (raccolta scores in cima)
assert(urls.every((u) => /\/documents\/groups\/itch(\/scores$|:run)/.test(u)), urls.join("\n"));
assert.strictEqual(new Connection().status, "connecting");
assert.strictEqual(sockets, 1);
if (MODES) assert(["mp", "powers", "geometry"].every((id) => MODES.some((m) => m.id === id)));

console.log("edition: ok");
