// Testi solo-web: ogni lingua ha tutte le chiavi, gli stessi segnaposto e solo lettere che il font Gold sa disegnare.
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { WEB_STRINGS } from "../src/config/webStrings.js";

const file = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const glyphs = [10, 12, 16].map((s) => [s, new Set(
  [...file(`assets/fonts/gold${s}.xml`).matchAll(/<char id="(\d+)"/g)].map((m) => String.fromCodePoint(Number(m[1]))))]);
const slots = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
const en = WEB_STRINGS.en;

for (const [lang, texts] of Object.entries(WEB_STRINGS)) {
  assert.deepStrictEqual(Object.keys(en).filter((k) => !(k in texts)), [], `testi mancanti (${lang})`);
  assert.deepStrictEqual(Object.keys(texts).filter((k) => !(k in en)), [], `testi in piu' (${lang})`);
  for (const [key, text] of Object.entries(texts)) {
    assert.strictEqual(slots(text), slots(en[key]), `segnaposto diversi: ${key} (${lang})`);
    for (const [size, set] of glyphs) {
      const bad = [...text].filter((c) => c !== "\n" && !set.has(c));
      assert(!bad.length, `gold${size} non ha "${bad.join("")}": ${key} (${lang})`);
    }
  }
}
console.log("i18n: ok");
