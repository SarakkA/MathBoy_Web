// Potenze e radici, difendi la torre: percorso, marcia, ritorno all'entrata, mappa, equazioni
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { Path, March } from "../src/core/march.js";
import { makePowers, nextShot } from "../src/math/powers.js";
import { TOWER_WAVES } from "../src/config/powersTower.js";
import { Op } from "../src/config/settings.js";

const path = new Path([[0, 0], [100, 0], [100, 50], [0, 50]]);
assert.strictEqual(path.length, 250);
const at = (s) => { const p = path.at(s); return [p.x, p.y]; };
assert.deepStrictEqual([at(-20), at(50), at(100), at(125), at(200), at(999)], [[-20, 0], [50, 0], [100, 0], [100, 25], [50, 50], [0, 50]]);

const m = new March(path, ["a", "b", "c"], { gap: 30, speed: 10, entry: 5 });
const pos = () => m.row.map((r) => [r.item, r.s]);
assert.deepStrictEqual(m.update(1), []);
assert.deepStrictEqual(pos(), [["a", 10], ["b", -20], ["c", -50]]);
m.update(1, (i) => i !== "b");
assert.deepStrictEqual(pos(), [["a", 20], ["b", -20], ["c", -40]], "chi e' fermo resta indietro");
m.remove("b");
assert.deepStrictEqual(pos(), [["a", 20], ["c", -40]], "gli altri non si spostano");
assert.deepStrictEqual(m.update(23), ["a"]);
assert.deepStrictEqual(m.update(1), [], "l'arrivo si segnala una volta sola");
assert.strictEqual(m.head, 250);
m.restart("a");
assert.deepStrictEqual(pos(), [["c", 200], ["a", 5]], "rispunta all'entrata");
m.restart("c");
assert.deepStrictEqual(pos(), [["a", 5], ["c", -25]], "o dietro all'ultimo, se e' ancora li'");

// gli slime vanno piu' veloci e sorpassano: la testa e' chi e' piu' avanti, non il primo della lista
const fast = { pace: 2 };
const q = new March(path, ["a", "b"], { gap: 30, speed: 10, entry: 5 });
q.add(fast);
q.update(5);
assert.deepStrictEqual(q.row.map((r) => r.s), [50, 20, 100]);
assert.strictEqual(q.head, 100);
q.update(1, () => true, true);
assert.deepStrictEqual(q.row.map((r) => r.s), [60, 30, 110], "in ingresso tutti allo stesso passo");
q.restart(fast);
assert.strictEqual(q.row.at(-1).s, 0, "dietro all'ultimo");

// la mappa: il sentiero finisce sotto la torre e il player non nasce in un ostacolo
const map = JSON.parse(readFileSync(new URL("../assets/maps/Potenze_map.json", import.meta.url)));
const [ex, ey] = map.path.at(-1);
assert(ex > map.tower.x && ex < map.tower.x + map.tower.width && ey > map.tower.y + map.tower.height);
assert(!map.obstacles.some((o) => map.player.x + 10 > o.x && map.player.x - 10 < o.x + o.width
  && map.player.y + 12 > o.y && map.player.y - 12 < o.y + o.height));
assert(map.chest.width > 0);

// le ondate: ogni equazione si risolve coi proiettili 1 2 3 5, una radice
// sbagliata si annulla con la potenza, i numeri restano leggibili, e ognuna e' piu' veloce (e non piu' facile) di quella prima
const shots = [];
for (const [w, { line }] of TOWER_WAVES.entries()) {
  let most = 0;
  for (let n = 0; n < 150; n++) {
    let total = 0;
    for (const spec of line) {
      let eq = makePowers(spec);
      const text = String(eq);
      const shown = eq.other.d;
      assert(shown.isInteger() && Math.abs(shown.num) <= 300, `ondata ${w + 1}: ${text}`);
      for (const r of [2, 3, 5]) {
        const wrong = eq.apply(Op.ROOT, r);
        if (wrong.note || wrong.isSolved()) continue;
        assert.strictEqual(String(wrong.apply(Op.POW, r)), text, `radice ${r} non annullabile`);
      }
      for (let k = 0; !eq.isSolved(); k++) {
        assert(k < 5, `troppi colpi: ${text}`);
        const [op, v] = nextShot(eq);
        assert([1, 2, 3, 5].includes(v), `${text}: proiettile ${v}`);
        eq = eq.apply(op, v);
        assert(!eq.note, `${text}: ${eq.note}`);
        total++;
      }
    }
    most = Math.max(most, total);
  }
  shots.push(most);
  if (w) assert(TOWER_WAVES[w].speed > TOWER_WAVES[w - 1].speed && most >= shots[w - 1]);
}
assert(Array.from({ length: 20 }, () => TOWER_WAVES[3].line.map((s) => String(makePowers(s))).join()).every((s) => s.includes("(x")), "parentesi nella quarta");
console.log("march: ok, colpi per ondata", shots.join(" "));
