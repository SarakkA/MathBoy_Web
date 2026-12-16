import { DEPTH } from "../config/settings.js";
import { shadowText } from "../core/utils.js";

const WIDTH = 56;
const REFILL = 0.45;     // s: a inizio ondata l'onda si ricarica
const POP = 0.35;        // s: il numero salta quando cambia
const LOW = 0.25;        // sotto questa frazione la punta dell'onda lampeggia

// aspetto dell'onda: colore, punta piu' chiara, ampiezza (px), frequenza (rad/px), velocita' (rad/s)
const STYLES = {
  normal: { color: 0xffc83c, head: 0xfff3c4, amp: 2, freq: 0.45, speed: 4 },
  fast: { color: 0x50d2ff, head: 0xe0f8ff, amp: 2, freq: 0.8, speed: 11 },
  boss: { color: 0xff5050, head: 0xffd2d2, amp: 3, freq: 0.32, speed: 3 },
};

/** Numero dell'ondata e tempo che manca, in alto a destra nel Survivor: al posto di una barra,
 *  un'onda sottile che si consuma. Gialla = ondata normale, azzurra e fitta = rapida,
 *  rossa e alta = boss. Quando il tempo e' fermo (troppi nemici) smette di scorrere. */
export default class WaveHud {
  /** right: bordo destro; y: centro della scritta */
  constructor(scene, right, y) {
    this.right = right;
    this.y = y;
    this.label = shadowText(scene, right, y + 1, "gold12", "Wave").setOrigin(1, 0.5).setScrollFactor(0).setDepth(DEPTH.hud);
    this.number = shadowText(scene, right, y, "gold16", "").setOrigin(1, 0.5).setScrollFactor(0).setDepth(DEPTH.hud);
    this.gfx = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH.hud);
    this.index = -1;
    this.phase = 0;
    this.sinceChange = 0;
  }

  /** kind: "normal" | "fast" | "boss"; remaining: da 1 a 0; frozen: tempo dell'ondata fermo */
  update(dt, { index, kind, remaining, frozen }) {
    const st = STYLES[kind];
    if (index !== this.index) {
      this.index = index;
      this.sinceChange = 0;
      this.number.setText(String(index + 1));
      this.number.main.setTint(st.color);
      this.label.setPosition(this.right - Math.ceil(this.number.main.width) - 4, this.y + 1);
    }
    this.sinceChange += dt;
    if (!frozen) this.phase += st.speed * dt;

    const pop = Math.max(0, 1 - this.sinceChange / POP);
    this.number.setPosition(this.right, this.y - Math.round(5 * Math.sin(pop * Math.PI)));

    const filled = Math.round(WIDTH * Math.min(remaining, this.sinceChange / REFILL));
    const x0 = this.right - WIDTH;
    const rowAt = (i) => this.y + 14 + Math.round(st.amp * Math.sin(i * st.freq + this.phase));
    const g = this.gfx.clear();
    for (let i = 0; i < WIDTH; i++) {
      const y = rowAt(i);
      if (i < filled) {
        g.fillStyle(0x191919, 1).fillRect(x0 + i, y + 1, 1, 2);
        g.fillStyle(st.color, 1).fillRect(x0 + i, y, 1, 2);
      } else {
        g.fillStyle(0x191919, 0.55).fillRect(x0 + i, y, 1, 2);   // parte gia' consumata
      }
    }
    if (filled <= 0) return;
    // punta: dove l'onda si sta consumando
    const blink = remaining < LOW && Math.sin(this.sinceChange * 14) < 0;
    const hx = x0 + filled - 2;
    const hy = rowAt(filled - 1) - 1;
    g.fillStyle(0x191919, 1).fillRect(hx - 1, hy, 5, 3).fillRect(hx, hy - 1, 3, 5);
    g.fillStyle(blink ? st.color : st.head, 1).fillRect(hx, hy, 3, 3);
  }
}
