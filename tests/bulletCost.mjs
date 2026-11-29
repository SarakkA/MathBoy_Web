// Test dei colpi minimi (src/math/bulletCost.js) contro src/utils/bullet_cost.py del
// gioco desktop: node tests/bulletCost.mjs
//
// bullet_cost_cases.json: 1000 casi calcolati con il Python, numeri n/d ("num") e
// polinomi (p/q)·x + r/s ("lin"), con diversi insiemi di proiettili.
import { readFileSync } from "node:fs";

const { numberCost, linearCost } = await import(new URL("../src/math/bulletCost.js", import.meta.url).href);
const { default: Frac } = await import(new URL("../src/math/fraction.js", import.meta.url).href);
const cases = JSON.parse(readFileSync(new URL("./bullet_cost_cases.json", import.meta.url), "utf8"));

let bad = 0;
for (const c of cases) {
  const got = c.k === "num"
    ? numberCost(new Frac(c.v[0], c.v[1]), c.vals)
    : linearCost(new Frac(c.v[0], c.v[1]), new Frac(c.v[2], c.v[3]), c.vals);
  if (got !== c.cost) {
    bad++;
    if (bad < 30) console.log(c.k, c.v.join(","), "proiettili", c.vals.join(","), "| web:", got, "| python:", c.cost);
  }
}
console.log(bad ? `${bad} casi su ${cases.length} diversi dal Python` : `ok: ${cases.length} casi uguali al Python`);
process.exit(bad ? 1 : 0);
