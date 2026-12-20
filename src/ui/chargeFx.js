import { BLU, ROSSO, ORO, DEPTH, CHARGE_TIME } from "../config/settings.js";

// Effetto della carica di × (blu) e ÷ (rosso) attorno al player:
// - palline di energia che nascono su un ovale attorno a lui e vengono risucchiate verso
//   il centro, sempre piu' veloci (con una scia);
// - fasci di energia a zig-zag che dall'esterno convergono sul player, brevi e tremolanti;
// - un nucleo luminoso che cresce con la carica;
// - a carica completa un'onda d'urto discreta: lampo e ovale del colore dell'arma che si
//   allarga e svanisce.
// Dove c'e' la seconda carica (potenza e radice) il flusso riparte dorato, con una seconda
// onda d'urto quando e' completa.
// L'ovale (schiacciato in verticale, Y_SCALE) e' un cerchio visto in prospettiva sul
// terreno, come l'ombra di rianimazione della coop.
// L'effetto parte solo dopo DELAY s: un colpo + o - (click breve) non lo fa comparire.
// Tutto in coordinate relative al player, cosi' l'effetto lo segue mentre cammina.
// Disegnato a mano con rettangoli di pixel (stile pixel art), una sola Graphics.

const DELAY = 0.2;               // s di pressione prima che compaia qualcosa
const START = DELAY / CHARGE_TIME;
const Y_SCALE = 0.55;            // schiacciamento verticale dell'ovale (prospettiva)
const CENTER_DY = 3;             // px: centro dell'ovale un po' sotto il centro del player
const SPAWN_R = [13, 20];        // px (semiasse orizzontale): dove nascono le palline
const ABSORB_R = 2;              // px: qui la pallina e' "assorbita"
const BALLS_PER_S = [14, 40];    // palline al secondo, da inizio a fine carica
const BALLS_FULL = 10;           // a carica piena il flusso si calma
const BEAMS_PER_S = [3, 10];     // fasci al secondo
const BEAM_LIFE = 0.14;          // s
const BEAM_JITTER = 0.06;        // s fra un tremolio e l'altro del fascio
const WAVE_TIME = 0.3;           // s dell'onda d'urto
const WAVE_R = [4, 24];          // semiasse orizzontale, da inizio a fine
const WAVE_ALPHA = 0.5;          // opacita' massima dell'onda (discreta)
const FLASH_TIME = 0.1;

const COLORS = { add: BLU, sub: ROSSO };

const lighten = (c, k) => {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const l = (v) => Math.round(v + (255 - v) * k);
  return (l(r) << 16) | (l(g) << 8) | l(b);
};
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;

export default class ChargeFx {
  /** getCenter: () => {x, y} del player, o null se non va disegnato (es. a terra) */
  constructor(scene, getCenter) {
    this.scene = scene;
    this.getCenter = getCenter;
    this.gfx = scene.add.graphics().setDepth(DEPTH.worldFx - 20);
    this.balls = [];   // { kind, color, a, d, v, size }
    this.beams = [];   // { kind, color, a, t, pts, jt }
    this.waves = [];   // { color, t }
    this.state = { add: { ratio: 0, power: 0, acc: 0, beamAcc: 0, full: false }, sub: { ratio: 0, power: 0, acc: 0, beamAcc: 0, full: false } };
    this.setFrame = -1;
    // si disegna da solo dopo l'update della scena: se in questo fotogramma nessuno ha
    // chiamato set (partita finita, schermata di upgrade...) la carica si spegne invece di
    // restare congelata a schermo
    scene.events.on("postupdate", this.tick, this);
    scene.events.once("shutdown", () => scene.events.off("postupdate", this.tick, this));
  }

  tick(time, delta) {
    if (this.setFrame !== this.scene.game.loop.frame) {
      this.set("add", 0, 0, false);
      this.set("sub", 0, 0, false);
    }
    this.update(Math.min(delta / 1000, 0.05), this.getCenter());
  }

  /** ratio della carica: 0 = non in carica, 0..1 in carica, 1 = piena. Sotto START
   *  (i primi DELAY s) l'effetto non c'e', poi la sua intensita' va da 0 a 1.
   *  power: seconda carica (potenza / radice), 0..1 */
  set(kind, ratio, power = 0, mark = true) {
    if (mark) this.setFrame = this.scene.game.loop.frame;
    ratio = ratio >= 1 ? 1 : ratio <= START ? 0 : (ratio - START) / (1 - START);
    const s = this.state[kind];
    if (ratio >= 1 && !s.full && s.ratio > 0) this.waves.push({ color: COLORS[kind], t: 0 });
    if (power >= 1 && s.power < 1) this.waves.push({ color: ORO, t: 0 });
    s.power = power;
    s.full = ratio >= 1;
    if (ratio <= 0 && s.ratio > 0) {
      // carica finita (sparato o annullato): via palline e fasci di quel colore
      this.balls = this.balls.filter((b) => b.kind !== kind);
      this.beams = this.beams.filter((b) => b.kind !== kind);
    }
    s.ratio = ratio;
  }

  update(dt, center) {
    const g = this.gfx.clear();
    if (!center) {
      this.balls = [];
      this.beams = [];
      this.waves = [];
      return;
    }
    const cx = center.x;
    const cy = center.y + CENTER_DY;
    // punto a distanza d (semiasse orizzontale) nella direzione a, sull'ovale in prospettiva
    const px = (a, d) => Math.round(cx + Math.cos(a) * d);
    const py = (a, d) => Math.round(cy + Math.sin(a) * d * Y_SCALE);

    for (const kind of ["add", "sub"]) {
      const s = this.state[kind];
      if (s.ratio <= 0) continue;
      // nuove palline e fasci, piu' fitti man mano che la carica sale
      const color = s.power > 0 ? ORO : COLORS[kind];
      const calm = s.full && (s.power <= 0 || s.power >= 1);
      const level = s.power > 0 ? s.power : s.ratio;
      s.acc += dt * (calm ? BALLS_FULL : lerp(BALLS_PER_S[0], BALLS_PER_S[1], level));
      while (s.acc >= 1) {
        s.acc -= 1;
        this.balls.push({ kind, color, a: rand(0, Math.PI * 2), d: rand(SPAWN_R[0], SPAWN_R[1]), v: rand(10, 25), size: Math.random() < 0.3 ? 3 : 2 });
      }
      if (!calm) {
        s.beamAcc += dt * lerp(BEAMS_PER_S[0], BEAMS_PER_S[1], level);
        while (s.beamAcc >= 1) {
          s.beamAcc -= 1;
          this.beams.push({ kind, color, a: rand(0, Math.PI * 2), t: 0, pts: null, jt: 0 });
        }
      }
      // nucleo luminoso al centro
      const core = lighten(color, 0.5);
      const r = lerp(1, 3, s.ratio);
      g.fillStyle(color, 0.12 + 0.12 * s.ratio).fillEllipse(cx, cy, (r + 3) * 2, (r + 3) * 2 * Y_SCALE);
      g.fillStyle(core, 0.35 + 0.3 * s.ratio).fillEllipse(cx, cy, r * 2, Math.max(2, r * 2 * Y_SCALE));
    }

    // fasci: zig-zag dall'esterno al centro, rigenerato a scatti (tremolio)
    for (const b of this.beams) {
      b.t += dt;
      b.jt -= dt;
      if (!b.pts || b.jt <= 0) {
        b.jt = BEAM_JITTER;
        const steps = 4;
        const r0 = SPAWN_R[1] + 3;
        b.pts = [];
        for (let k = 0; k <= steps; k++) {
          const d = lerp(r0, ABSORB_R + 1, k / steps);
          // scarto laterale di qualche pixel sui punti intermedi (angolo = px / raggio)
          const side = k === 0 || k === steps ? 0 : rand(-3, 3);
          b.pts.push({ a: b.a + side / d, d });
        }
      }
      const alpha = 1 - b.t / BEAM_LIFE;
      if (alpha <= 0) continue;
      // alone colorato largo e filo chiaro al centro: si vede anche sul prato
      const pts = b.pts.map((p) => [px(p.a, p.d) + 0.5, py(p.a, p.d) + 0.5]);
      for (const [w, col, al] of [[3, b.color, 0.45 * alpha], [1, lighten(b.color, 0.75), alpha]]) {
        g.lineStyle(w, col, al).beginPath();
        pts.forEach(([px, py], k) => (k === 0 ? g.moveTo(px, py) : g.lineTo(px, py)));
        g.strokePath();
      }
    }
    this.beams = this.beams.filter((b) => b.t < BEAM_LIFE);

    // palline: accelerano verso il centro; scia di un paio di pixel dietro
    for (const b of this.balls) {
      b.v += dt * 140;
      b.d -= b.v * dt;
      const x = px(b.a, b.d);
      const y = py(b.a, b.d);
      const col = b.color;
      const tail = Math.min(4, b.v * 0.05);
      g.lineStyle(1, lighten(col, 0.45), 0.6)
        .lineBetween(x + 0.5, y + 0.5, px(b.a, b.d + tail) + 0.5, py(b.a, b.d + tail) + 0.5);
      if (b.size === 3) {
        g.fillStyle(col, 1).fillRect(x - 1, y, 3, 1).fillRect(x, y - 1, 1, 3);
      } else {
        g.fillStyle(col, 1).fillRect(x, y, 2, 2);
      }
      g.fillStyle(lighten(col, 0.6), 1).fillRect(x, y, 1, 1);
    }
    this.balls = this.balls.filter((b) => b.d > ABSORB_R);

    // onda d'urto della carica completa: ovale che si allarga, discreto
    for (const w of this.waves) {
      w.t += dt;
      const k = Math.min(1, w.t / WAVE_TIME);
      const ease = 1 - (1 - k) * (1 - k);
      if (w.t < FLASH_TIME) g.fillStyle(0xffffff, 0.4 * (1 - w.t / FLASH_TIME)).fillEllipse(cx, cy, 12, 12 * Y_SCALE);
      const r = lerp(WAVE_R[0], WAVE_R[1], ease);
      g.lineStyle(k < 0.4 ? 2 : 1, w.color, WAVE_ALPHA * (1 - k)).strokeEllipse(cx, cy, r * 2, r * 2 * Y_SCALE);
      g.lineStyle(1, 0xffffff, 0.3 * (1 - k)).strokeEllipse(cx, cy, r * 1.5, r * 1.5 * Y_SCALE);
    }
    this.waves = this.waves.filter((w) => w.t < WAVE_TIME);
  }

  destroy() {
    this.gfx.destroy();
  }
}
