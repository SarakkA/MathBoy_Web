import { DEPTH } from "../config/settings.js";

const FIRE_COLOR = 0xff4a1a;
const EDGE_COLOR = 0xffd040;
const GLOW_COLOR = 0xff8a20;
const QUARTER_POINTS = 24;    // lati per quarto di cerchio: errore < 0.5 px anche a raggio 750
const OUTER_MARGIN = 2000;    // il fuoco si estende ben oltre la mappa (camera ai bordi)
const REDRAW_EPS = 0.5;       // px: sotto questa variazione non si ridisegna
const FLAME_TRIES = 8;        // tentativi per far nascere una fiamma dentro la visuale

/** Fuoco della furia dell'Arena online (MathBoy2/src/network/fury.py).
 *  Tutto fuori dal cerchio (cx, cy, raggio) brucia; il raggio si calcola in locale
 *  dal tempo REALE trascorso dall'arrivo del FURY_START (startAt, performance.now),
 *  non sommando i dt: in una scheda in background il ciclo di Phaser si ferma, e
 *  tornandoci il fuoco deve essere gia' dove lo vede il server. Stessa formula di
 *  fury.zone_radius:
 *  attesa (hold) -> restringimento lineare (shrink) -> raggio finale.
 *  Chi muore lo decide il server: qui c'e' solo il disegno. */
export default class FireZone {
  constructor(scene, { cx, cy, r0, r1, hold, shrink, startAt = performance.now() }) {
    this.scene = scene;
    this.cx = cx;
    this.cy = cy;
    this.r0 = r0;
    this.r1 = r1;
    this.hold = hold;
    this.shrink = shrink;
    this.startAt = startAt;
    this.drawnR = -1;
    this.flicker = 0;

    // area in fiamme: solo rettangoli e triangoli che non si sovrappongono (vedi draw).
    // Niente maschere, tratti spessi o poligoni bucati: uguale in WebGL e in Canvas
    this.fill = scene.add.graphics().setDepth(DEPTH.worldFx - 50);
    this.edge = scene.add.graphics().setDepth(DEPTH.worldFx - 49);

    // fiamme che salgono dal bordo, nate solo nel pezzo di bordo inquadrato
    const zone = this;
    this.flames = scene.add.particles(0, 0, "px", {
      emitZone: { type: "random", source: { getRandomPoint: (p) => zone.randomEdgePoint(p) } },
      speedY: { min: -55, max: -25 }, speedX: { min: -10, max: 10 },
      lifespan: { min: 450, max: 850 }, scale: { start: 2.2, end: 0.4 },
      alpha: { start: 0.95, end: 0 }, tint: [0xffe066, 0xffb02e, 0xff6a1a, FIRE_COLOR],
      frequency: 30, quantity: 4,
    }).setDepth(DEPTH.worldFx - 48);

    this.draw();
  }

  /** secondi di furia trascorsi */
  get t() {
    return (performance.now() - this.startAt) / 1000;
  }

  get radius() {
    if (this.t <= this.hold) return this.r0;
    if (this.shrink <= 0) return this.r1;
    const k = Math.min(1, (this.t - this.hold) / this.shrink);
    return this.r0 + (this.r1 - this.r0) * k;
  }

  /** vero se il punto e' nel fuoco (solo per la grafica: decide il server) */
  contains(x, y) {
    return Math.hypot(x - this.cx, y - this.cy) > this.radius;
  }

  /** punto a caso sul bordo, preferendo quelli dentro la visuale della camera */
  randomEdgePoint(p) {
    const r = this.radius;
    const view = this.scene.cameras.main.worldView;
    for (let i = 0; i < FLAME_TRIES; i++) {
      const a = Math.random() * Math.PI * 2;
      p.x = this.cx + Math.cos(a) * r;
      p.y = this.cy + Math.sin(a) * r;
      if (p.x > view.x - 16 && p.x < view.right + 16 && p.y > view.y - 16 && p.y < view.bottom + 24) break;
    }
    return p;
  }

  draw() {
    const r = this.radius;
    this.drawnR = r;
    const { cx, cy } = this;
    const W = this.scene.mapW;
    const H = this.scene.mapH;
    const M = OUTER_MARGIN;
    const g = this.fill.clear().fillStyle(FIRE_COLOR, 1);

    // fuori dal quadrato che contiene il cerchio: quattro rettangoli
    g.fillRect(-M, -M, W + 2 * M, Math.max(0, cy - r + M));                // sopra
    g.fillRect(-M, cy + r, W + 2 * M, Math.max(0, H + M - (cy + r)));      // sotto
    g.fillRect(-M, cy - r, Math.max(0, cx - r + M), 2 * r);                // sinistra
    g.fillRect(cx + r, cy - r, Math.max(0, W + M - (cx + r)), 2 * r);      // destra

    // fra il quadrato e il cerchio: negli angoli, ventagli di triangoli dall'angolo
    // all'arco. Visto dall'angolo l'arco e' monotono, quindi i triangoli non si
    // sovrappongono (niente zone piu' scure, niente triangolazioni da sbagliare)
    const corners = [
      [cx - r, cy - r, Math.PI],          // alto-sinistra
      [cx + r, cy - r, Math.PI * 1.5],    // alto-destra
      [cx + r, cy + r, 0],                // basso-destra
      [cx - r, cy + r, Math.PI * 0.5],    // basso-sinistra
    ];
    for (const [kx, ky, a0] of corners) {
      let px = cx + Math.cos(a0) * r;
      let py = cy + Math.sin(a0) * r;
      for (let i = 1; i <= QUARTER_POINTS; i++) {
        const a = a0 + (i / QUARTER_POINTS) * (Math.PI / 2);
        const qx = cx + Math.cos(a) * r;
        const qy = cy + Math.sin(a) * r;
        g.fillTriangle(kx, ky, px, py, qx, qy);
        px = qx;
        py = qy;
      }
    }
  }

  update(dt) {
    if (Math.abs(this.radius - this.drawnR) >= REDRAW_EPS) this.draw();

    // il fuoco "respira": alpha del riempimento e bordo che pulsa
    this.flicker += dt;
    this.fill.setAlpha(0.42 + 0.03 * Math.sin(this.flicker * 9) + 0.02 * Math.sin(this.flicker * 23));
    const pulse = 0.6 + 0.4 * Math.sin(this.flicker * 6);
    this.edge.clear()
      .lineStyle(10, GLOW_COLOR, 0.35 * pulse).strokeCircle(this.cx, this.cy, this.drawnR)
      .lineStyle(3, EDGE_COLOR, 0.6 + 0.4 * pulse).strokeCircle(this.cx, this.cy, this.drawnR);
  }

  destroy() {
    this.fill.destroy();
    this.edge.destroy();
    this.flames.destroy();
  }
}
