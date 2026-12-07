import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H } from "../config/settings.js";

// Transizioni tra una schermata e l'altra, in stile pixel: lo schermo si copre a blocchi
// di CELL px (griglia 32x18) e poi si scopre nella schermata nuova.
// Ogni transizione e' { name, make() }: make() prepara lo stato di una partita (ordini
// casuali, ...) e ritorna draw(g, p), che disegna la copertura con p da 0 (niente) a 1 (tutto).
// Per scoprire si ridisegna la stessa copertura con p che torna da 1 a 0.

const CELL = 20;
const COLS = W / CELL;   // 32
const ROWS = H / CELL;   // 18
export const COVER_COLOR = 0x0d0d18; // quasi nero, come lo sfondo dei menu
const STEP = 4;          // le misure che crescono vanno a scatti di 4 px: niente movimento liscio

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const snap = (v) => Math.round(v / STEP) * STEP;

/** copertura di una cella: parte quando p arriva al suo turno (order 0..1) e dura `dur` */
const cellK = (p, order, dur) => clamp01((p - order * (1 - dur)) / dur);

/** per ogni cella della griglia: (cx, cy, x, y) */
function eachCell(fn) {
  for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) fn(cx, cy, cx * CELL, cy * CELL);
}

/** quadrato che cresce dal centro della cella */
function growSquare(g, x, y, k) {
  if (k <= 0) return;
  const s = k >= 1 ? CELL : snap(CELL * k);
  if (s > 0) g.fillRect(x + (CELL - s) / 2, y + (CELL - s) / 2, s, s);
}

/** rombo che cresce dal centro della cella (a k=1 la copre tutta) */
function growDiamond(g, x, y, k) {
  if (k <= 0) return;
  if (k >= 1) { g.fillRect(x, y, CELL, CELL); return; }
  const r = snap(CELL * k);
  const cx = x + CELL / 2;
  const cy = y + CELL / 2;
  g.fillPoints([{ x: cx, y: cy - r }, { x: cx + r, y: cy }, { x: cx, y: cy + r }, { x: cx - r, y: cy }], true);
}

function shuffled(n) {
  const a = Array.from({ length: n }, (_, i) => i);
  Phaser.Utils.Array.Shuffle(a);
  return a;
}

export const TRANSITIONS = [
  {
    name: "Quadrati in diagonale",
    make: () => (g, p) => eachCell((cx, cy, x, y) =>
      growSquare(g, x, y, cellK(p, (cx + cy) / (COLS + ROWS - 2), 0.35))),
  },
  {
    name: "Pixel a caso",
    make: () => {
      const order = shuffled(COLS * ROWS);
      return (g, p) => eachCell((cx, cy, x, y) => {
        if (cellK(p, order[cy * COLS + cx] / (COLS * ROWS - 1), 0.02) > 0) g.fillRect(x, y, CELL, CELL);
      });
    },
  },
  {
    name: "Cerchio che si chiude",
    make: () => {
      const max = Math.hypot(COLS / 2, ROWS / 2);
      return (g, p) => eachCell((cx, cy, x, y) => {
        const d = Math.hypot(cx + 0.5 - COLS / 2, cy + 0.5 - ROWS / 2) / max;
        growSquare(g, x, y, cellK(p, 1 - d, 0.15));
      });
    },
  },
  {
    name: "Rombi dal centro",
    make: () => {
      const max = COLS / 2 + ROWS / 2;
      return (g, p) => eachCell((cx, cy, x, y) => {
        const d = (Math.abs(cx + 0.5 - COLS / 2) + Math.abs(cy + 0.5 - ROWS / 2)) / max;
        growDiamond(g, x, y, cellK(p, d, 0.3));
      });
    },
  },
  {
    name: "Persiane",
    make: () => (g, p) => {
      for (let cy = 0; cy < ROWS; cy++) {
        const k = cellK(p, cy / (ROWS - 1), 0.5);
        const h = k >= 1 ? CELL : snap(CELL * k);
        if (h > 0) g.fillRect(0, cy * CELL, W, h);
      }
    },
  },
  {
    name: "Colonne che cadono",
    make: () => {
      const delay = Array.from({ length: COLS }, () => Math.random());
      return (g, p) => {
        for (let cx = 0; cx < COLS; cx++) {
          const k = cellK(p, delay[cx], 0.45);
          // altezza a blocchi interi: la colonna scende una cella alla volta
          const h = k >= 1 ? H : Math.floor(k * ROWS) * CELL;
          if (h > 0) g.fillRect(cx * CELL, 0, CELL, h);
        }
      };
    },
  },
  {
    name: "Scacchiera",
    make: () => (g, p) => eachCell((cx, cy, x, y) =>
      growSquare(g, x, y, (cx + cy) % 2 === 0 ? clamp01(p * 2) : clamp01(p * 2 - 1))),
  },
  {
    name: "Spirale",
    make: () => {
      // ordine a spirale dal bordo verso il centro
      const order = new Array(COLS * ROWS);
      let left = 0, right = COLS - 1, top = 0, bottom = ROWS - 1, i = 0;
      while (left <= right && top <= bottom) {
        for (let x = left; x <= right; x++) order[top * COLS + x] = i++;
        for (let y = top + 1; y <= bottom; y++) order[y * COLS + right] = i++;
        if (top < bottom) for (let x = right - 1; x >= left; x--) order[bottom * COLS + x] = i++;
        if (left < right) for (let y = bottom - 1; y > top; y--) order[y * COLS + left] = i++;
        left++; right--; top++; bottom--;
      }
      return (g, p) => eachCell((cx, cy, x, y) =>
        growSquare(g, x, y, cellK(p, order[cy * COLS + cx] / (COLS * ROWS - 1), 0.06)));
    },
  },
  {
    name: "Sipario a zigzag",
    make: () => (g, p) => {
      // due tende da sinistra e da destra; ogni riga un po' sfasata, cosi' il bordo e' a denti
      for (let cy = 0; cy < ROWS; cy++) {
        const k = cellK(p, (cy % 2) * 0.08 + (cy % 3) * 0.04, 0.8);
        const w = k >= 1 ? W / 2 : Math.floor(k * (COLS / 2)) * CELL;
        if (w <= 0) continue;
        g.fillRect(0, cy * CELL, w, CELL);
        g.fillRect(W - w, cy * CELL, w, CELL);
      }
    },
  },
];

let lastIndex = -1;

/** una transizione a caso, mai la stessa due volte di fila */
export function pickTransition() {
  let i = Phaser.Math.Between(0, TRANSITIONS.length - 1);
  if (i === lastIndex) i = (i + 1) % TRANSITIONS.length;
  lastIndex = i;
  return i;
}

/** cambio di schermata con una transizione a caso (scenes/TransitionScene.js): al posto di
 *  fadeOut + scene.start. Ritorna false se ce n'e' gia' una in corso */
export function changeScene(scene, key, data) {
  return transition(scene, () => scene.scene.start(key, data));
}

/** come changeScene, ma a schermo coperto esegue `action` (che deve cambiare scena da se') */
export function transition(scene, action) {
  return scene.scene.get("Transition").play(action);
}

/** disegna la copertura sopra la scena: from/to da 0 (niente) a 1 (tutto coperto).
 *  draw: la funzione ritornata da make() (la stessa tra copertura e scoperta).
 *  Ritorna la Graphics; onDone a fine animazione. */
export function playCover(scene, draw, { from, to, ms, onDone }) {
  const g = scene.add.graphics().setScrollFactor(0).setDepth(100000);
  const render = (p) => { g.clear().fillStyle(COVER_COLOR, 1); draw(g, p); };
  render(from);
  scene.tweens.addCounter({
    from, to, duration: ms,
    onUpdate: (tw) => render(tw.getValue()),
    onComplete: () => { render(to); onDone?.(g); },
  });
  return g;
}
