import { overlaps } from "./utils.js";

/** Griglia per far camminare i nemici attorno a muri e acqua (gli scheletri della
 *  modalita' Specchio). Una sola "mappa delle distanze" verso il bersaglio, ricalcolata solo
 *  quando il bersaglio cambia cella: tutti i nemici la seguono scendendo verso lo 0.
 *  pad: mezzo ingombro del nemico, le celle che gli farebbero toccare un ostacolo sono chiuse. */
export default class NavGrid {
  constructor(width, height, obstacles, { cell = 8, pad = 6 } = {}) {
    this.cell = cell;
    this.cols = Math.ceil(width / cell);
    this.rows = Math.ceil(height / cell);
    this.blocked = new Uint8Array(this.cols * this.rows);
    this.dist = new Int32Array(this.cols * this.rows).fill(-1);
    this.target = -1;
    const r = new Phaser.Geom.Rectangle();
    for (let cy = 0; cy < this.rows; cy++) {
      for (let cx = 0; cx < this.cols; cx++) {
        r.setTo(cx * cell + cell / 2 - pad, cy * cell + cell / 2 - pad, pad * 2, pad * 2);
        if (obstacles.some((o) => overlaps(r, o))) this.blocked[cy * this.cols + cx] = 1;
      }
    }
  }

  index(x, y) {
    const cx = Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.cell)));
    const cy = Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.cell)));
    return cy * this.cols + cx;
  }

  center(i) {
    return { x: (i % this.cols) * this.cell + this.cell / 2, y: Math.floor(i / this.cols) * this.cell + this.cell / 2 };
  }

  /** vicini in 8 direzioni, senza tagliare gli angoli dei muri */
  neighbors(i) {
    const out = [];
    const cx = i % this.cols;
    const cy = Math.floor(i / this.cols);
    const free = (x, y) => x >= 0 && y >= 0 && x < this.cols && y < this.rows && !this.blocked[y * this.cols + x];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || !free(cx + dx, cy + dy)) continue;
        if (dx && dy && (!free(cx + dx, cy) || !free(cx, cy + dy))) continue;
        out.push((cy + dy) * this.cols + cx + dx);
      }
    }
    return out;
  }

  /** distanze (in passi) di ogni cella libera dal bersaglio */
  setTarget(x, y) {
    const t = this.index(x, y);
    if (t === this.target) return;
    this.target = t;
    this.dist.fill(-1);
    this.dist[t] = 0;
    const queue = [t];
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      for (const n of this.neighbors(i)) {
        if (this.dist[n] !== -1) continue;
        this.dist[n] = this.dist[i] + 1;
        queue.push(n);
      }
    }
  }

  /** prossimo punto verso il bersaglio; null se da qui non si arriva (o si e' gia' li') */
  next(x, y) {
    const i = this.index(x, y);
    let best = null;
    let bestD = this.dist[i] === -1 ? Infinity : this.dist[i];
    for (const n of this.neighbors(i)) {
      const d = this.dist[n];
      if (d !== -1 && d < bestD) { bestD = d; best = n; }
    }
    return best === null ? null : this.center(best);
  }
}
