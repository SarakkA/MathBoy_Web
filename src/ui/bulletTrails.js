import { Op } from "../config/settings.js";

// Scia dei proiettili, in tutte le modalita': pochi quadretti tenui che si restringono e svaniscono.
// Ogni colpo ha un Graphics suo, appena sotto la pallina; quando il colpo sparisce la scia
// finisce di svanire da sola.

const EVERY = 6;            // px percorsi tra un quadretto e l'altro
const SPREAD = 3;           // px di scarto dalla traiettoria
const SIZE = 2;             // px: lato iniziale
const ALPHA = 0.45;         // opacita' iniziale
const LIFE = [0.25, 0.5];   // s
const GRID = 2;             // px: i quadretti sono allineati a una griglia, stile pixel art
const BRIGHT_BLUE = 0x285aff; // il blu dei colpi + e × e' troppo scuro per una scia trasparente

const rand = (a, b) => a + Math.random() * (b - a);
const snap = (v) => Math.round(v / GRID) * GRID;

const lighten = (c, k) => {
  const l = (v) => Math.round(v + (255 - v) * k);
  return (l((c >> 16) & 255) << 16) | (l((c >> 8) & 255) << 8) | l(c & 255);
};

export default class BulletTrails {
  constructor(scene) {
    this.scene = scene;
    this.trails = new Map();     // proiettile -> { g, parts, colors, dist }
    // si disegna da sola dopo l'update della scena, anche quando i proiettili sono fermi
    scene.events.on("postupdate", this.tick, this);
    scene.events.once("shutdown", () => {
      scene.events.off("postupdate", this.tick, this);
      this.trails.clear();
    });
  }

  /** lo chiama il proiettile dopo ogni spostamento di `moved` px */
  track(b, moved) {
    let tr = this.trails.get(b);
    if (!tr) {
      // colore della pozione attiva, altrimenti quello dell'operazione
      const color = b.aura ?? (b.op === Op.ADD || b.op === Op.MUL ? BRIGHT_BLUE : b.color);
      tr = { g: this.scene.add.graphics(), parts: [], colors: [color, lighten(color, 0.55)], dist: 0 };
      this.trails.set(b, tr);
    }
    tr.g.setDepth(b.y + 19.9);
    tr.dist += moved;
    while (tr.dist >= EVERY) {
      tr.dist -= EVERY;
      tr.parts.push({
        t: 0, life: rand(...LIFE), color: Phaser.Utils.Array.GetRandom(tr.colors),
        x: snap(b.x - b.dirX * tr.dist + rand(-SPREAD, SPREAD)), y: snap(b.y - b.dirY * tr.dist + rand(-SPREAD, SPREAD)),
      });
    }
  }

  tick(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    for (const [b, tr] of this.trails) {
      tr.g.clear();
      for (const q of tr.parts) q.t += dt;
      tr.parts = tr.parts.filter((q) => q.t < q.life);
      for (const q of tr.parts) {
        const k = 1 - q.t / q.life;
        const s = Math.ceil(SIZE * k);
        tr.g.fillStyle(q.color, ALPHA * k).fillRect(q.x, q.y, s, s);
      }
      if (b.dead && !tr.parts.length) {
        tr.g.destroy();
        this.trails.delete(b);
      }
    }
  }
}
