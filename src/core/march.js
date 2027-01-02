// Marcia in fila lungo un percorso (Potenze e radici): solo i conti, senza
// Phaser, cosi' si provano con node tests/march.mjs.

/** percorso a tratti dritti: punti [x, y] */
export class Path {
  constructor(points) {
    this.points = points;
    this.starts = [0];        // distanza dall'inizio a ogni punto
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1];
      const [bx, by] = points[i];
      this.starts.push(this.starts[i - 1] + Math.hypot(bx - ax, by - ay));
    }
    this.length = this.starts[this.starts.length - 1];
  }

  /** punto a distanza s e direzione; prima dell'inizio si prolunga il primo tratto */
  at(s) {
    const { points, starts } = this;
    const d = Math.min(s, this.length);
    let i = 1;
    while (i < points.length - 1 && d > starts[i]) i++;
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const len = starts[i] - starts[i - 1];
    const k = (d - starts[i - 1]) / len;
    return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, dx: (bx - ax) / len, dy: (by - ay) / len };
  }
}

/** ognuno cammina per conto suo, s e' la distanza percorsa. Chi ha un passo piu' lungo
 *  (item.pace, gli slime) puo' sorpassare: row non e' per forza in ordine */
export class March {
  constructor(path, items, { gap, speed, entry = 0 }) {
    Object.assign(this, { path, gap, speed, entry });
    this.row = items.map((item, i) => ({ item, s: -i * gap }));
  }

  /** quanta strada ha fatto il piu' avanti */
  get head() { return Math.max(-Infinity, ...this.row.map((m) => m.s)); }

  add(item, s = 0) { this.row.push({ item, s }); }

  /** avanza chi puo' (canMove); together: tutti allo stesso passo (l'ingresso). Ritorna chi e' arrivato in fondo in questo passo */
  update(dt, canMove = () => true, together = false) {
    const arrived = [];
    for (const m of this.row) {
      if (m.s >= this.path.length || !canMove(m.item)) continue;
      m.s = Math.min(this.path.length, m.s + this.speed * (together ? 1 : m.item.pace ?? 1) * dt);
      if (m.s >= this.path.length) arrived.push(m.item);
    }
    return arrived;
  }

  remove(item) { this.row = this.row.filter((m) => m.item !== item); }

  /** si ricomincia da capo: all'entrata, o dietro all'ultimo se e' ancora li' vicino */
  restart(item) {
    this.remove(item);
    const last = Math.min(Infinity, ...this.row.map((m) => m.s));
    this.add(item, Math.min(this.entry, last - this.gap));
  }
}
