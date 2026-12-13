// Polinomio con le parentesi (mondo Q[x] e lato sinistro di qualche equazione di Eqz,
// solo web): k·(x + c) + d, per esempio
//
//   2(x + 1)      (x - 3)/2      2(x + 1) + 1      2(x + 1)/3 - 4
//
// Il colpo non entra mai nelle parentesi:
//   + e -  cambiano il numero fuori        2(x + 1) + 1  -> 2(x + 1) + 2
//   × e ÷  cambiano il coefficiente k      2(x + 1) × 3  -> 6(x + 1)
//          e anche il numero fuori         (2(x + 1) + 4) ÷ 2 -> (x + 1) + 2
// Le parentesi si sciolgono solo quando k torna 1, cioe' dividendo (o moltiplicando) per il
// coefficiente giusto: da li' in poi e' un polinomio come gli altri (Linear), x + c + d.
//
// Come funzione e' sempre k·x + (k·c + d), e i colpi la trasformano come trasformerebbero
// quel Linear: i colpi minimi sono quelli del polinomio espanso (bulletCost.js).
import { Op } from "../config/settings.js";
import Frac from "./fraction.js";
import { Linear } from "./linear.js";
import { magnitudeTokens, termTokens } from "./tokens.js";

export class Paren {
  /** k·(x + c) + d, oppure il Linear x + c + d se k = 1 (niente parentesi da mostrare) */
  static make(k, c, d = 0) {
    k = Frac.from(k);
    c = Frac.from(c);
    d = Frac.from(d);
    if (k.isOne()) return new Linear(1, c.add(d));
    return new Paren(k, c, d);
  }

  constructor(k, c, d) {
    this.k = k; // coefficiente davanti alle parentesi (mai 1)
    this.c = c; // numero dentro le parentesi: non cambia mai
    this.d = d; // numero fuori
  }

  /** la stessa funzione senza parentesi: k·x + (k·c + d) */
  expanded() {
    return new Linear(this.k, this.k.mul(this.c).add(this.d));
  }

  // come un Linear (coefficiente della x e termine noto del polinomio espanso): cosi' un
  // lato di Equation puo' essere una parentesi (mondo Eqz, stanza 3)
  get a() { return this.k; }
  get b() { return this.k.mul(this.c).add(this.d); }
  isX() { return false; }
  isConstant() { return false; }

  apply(op, value) {
    if (typeof value === "string") return this; // proiettili-lettera: qui non esistono
    if (op === Op.ADD) return Paren.make(this.k, this.c, this.d.add(value));
    if (op === Op.SUB) return Paren.make(this.k, this.c, this.d.sub(value));
    if (op === Op.MUL) return Paren.make(this.k.mul(value), this.c, this.d.mul(value));
    if (op === Op.DIV) {
      if (Frac.from(value).isZero()) return this;
      return Paren.make(this.k.div(value), this.c, this.d.div(value));
    }
    return this;
  }

  isSolved() { return false; } // con k diverso da 1 non e' mai solo x

  toString() { return `${this.k}(x + ${this.c}) + ${this.d}`; }

  /** 2(x + 1) + 1 · -(x - 3) · (x + 1)/2 impilata · 2(x + 1)/3 impilata */
  toTokens() {
    const inside = [{ t: "text", s: "x" }, ...termTokens(this.c, null, false)];
    const group = [{ t: "text", s: "(" }, ...inside, { t: "text", s: ")" }];
    const k = this.k.abs();
    const out = [];
    if (this.k.sign() < 0) out.push({ t: "sign", s: "-" });
    if (k.isInteger()) {
      if (!k.isOne()) out.push({ t: "text", s: String(k.num) });
      out.push(...group);
    } else {
      // frazione: (x + c)/q senza parentesi sopra la barra, p(x + c)/q con
      const num = k.num === 1 ? inside : [...magnitudeTokens(new Frac(k.num), null), ...group];
      out.push({ t: "frac", num, den: String(k.den) });
    }
    if (!this.d.isZero()) out.push(...termTokens(this.d, null, false));
    return out;
  }
}
