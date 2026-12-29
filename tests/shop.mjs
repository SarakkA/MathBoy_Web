// Mercato: acquisti, monete, cosa si indossa, e coerenza di palettes.json con i nomi tradotti.
import assert from "node:assert";
import { readFileSync } from "node:fs";

let saved = JSON.stringify({ name: "A", skin: 1, totalScore: 100 }); // profilo di prima del mercato
globalThis.window = {
  location: { hostname: "sarakka.github.io", search: "?coins=9999" }, // fuori dal locale non regala niente
  localStorage: { getItem: () => saved, setItem: (k, v) => { saved = v; } },
};
const { getProfile, owns, buyItem, wearItem, wearing } = await import("../src/core/profile.js");
const { WEB_STRINGS } = await import("../src/config/webStrings.js");
const pal = JSON.parse(readFileSync(new URL("../assets/skins/palettes.json", import.meta.url)));

assert.strictEqual(getProfile().totalScore, 100);
assert.deepStrictEqual(wearing(), { hair: null, cloth: null, special: null });

assert(buyItem("hair", "rosso", 30));
assert(!owns("cloth", "rosso"), "capelli e vestito rossi sono due cose diverse");
assert(!buyItem("hair", "rosso", 30), "non si paga due volte");
assert(buyItem("cloth", "blu", 50));
assert.strictEqual(getProfile().totalScore, 20);
assert(!buyItem("special", "oro", 200), "monete insufficienti");
assert.strictEqual(getProfile().totalScore, 20);
wearItem("special", "oro");
assert.deepStrictEqual(wearing(), { hair: "rosso", cloth: "blu", special: null }, "non comprato: non si indossa");

getProfile().totalScore = 200;
assert(buyItem("special", "oro", 200));
assert.strictEqual(wearing().special, "oro");
wearItem("special", null);
assert.deepStrictEqual(wearing(), { hair: "rosso", cloth: "blu", special: null }, "tolto il completo tornano capelli e vestito");
assert.deepStrictEqual(JSON.parse(saved).outfit, wearing());
assert(JSON.parse(saved).owned["special.oro"]);

const LANGS = ["it", "en", "es", "fr", "de"];
for (const key of Object.keys(WEB_STRINGS.it).filter((k) => k.startsWith("web.shop") || k === "web.back")) {
  for (const lang of LANGS) assert(WEB_STRINGS[lang][key], `manca ${key} (${lang})`);
}
for (const [group, items] of Object.entries(pal)) {
  for (const [id, it] of Object.entries(items)) {
    assert(Number.isInteger(it.price) && it.price > 0, `${group}.${id}`);
    for (const lang of LANGS) assert(WEB_STRINGS[lang][`web.c.${id}`], `manca web.c.${id} (${lang})`);
  }
}
console.log("shop: ok");
