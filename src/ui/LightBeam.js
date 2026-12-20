import { VIOLA } from "../config/settings.js";

// Fascio di luce della modalita' Geometria: parte da un capo della retta e corre fino all'altro,
// con un'onda luminosa in testa; poi resta acceso (alone, corpo, nucleo bianco che pulsa, scariche
// che corrono lungo la retta e scintille che salgono) e si assottiglia fino a sparire.
// E' azzurro, e diventa d'oro appena qualcuno lo prende.
// Le sfumature sono a fasce nette, in stile pixel art. Con la maschera non esce dal piano.

const SWEEP = 0.16;            // s per attraversare tutto il piano
const FADE = 0.55;             // s dell'assottigliamento finale
const ICE = 0x3cc8ff;
const GOLD = 0xffb81e;         // piu' caldo di ORO: sul prato il giallo chiaro vira al verde
const BANDS = 8;               // fasce della sfumatura, per lato
const TEX = "light_beam";
const STREAKS = 9;             // scariche che corrono sul fascio
const SPARKS_PER_S = 70;

/** striscia larga 4 px, sfumata dal centro (bianco pieno) ai bordi (trasparente) */
function beamTexture(scene) {
  if (scene.textures.exists(TEX)) return TEX;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  for (let i = 0; i < BANDS; i++) {
    const k = (i + 1) / BANDS;                  // 1 = fascia centrale
    g.fillStyle(0xffffff, k);
    g.fillRect(0, i * 4, 4, 4).fillRect(0, (2 * BANDS - 1 - i) * 4, 4, 4);
  }
  g.generateTexture(TEX, 4, BANDS * 8);
  g.destroy();
  return TEX;
}

export default class LightBeam {
  /** p1, p2: capi della retta; half: meta' larghezza; life: durata in s; mask: maschera del piano */
  constructor(scene, p1, p2, { half, life, depth, mask }) {
    this.scene = scene;
    this.half = half;
    this.life = life;
    this.angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    this.dx = Math.cos(this.angle);
    this.dy = Math.sin(this.angle);
    // un po' piu' lungo della retta: ai bordi lo taglia la maschera, non un capo storto
    this.x = p1.x - this.dx * half * 2;
    this.y = p1.y - this.dy * half * 2;
    this.len = Math.hypot(p2.x - p1.x, p2.y - p1.y) + half * 4;
    this.color = ICE;

    const add = Phaser.BlendModes.ADD;
    // alone e corpo coprono il prato invece di sommarsi (tinte piu' pulite), il nucleo si somma
    const layer = (d) => scene.add.image(this.x, this.y, beamTexture(scene)).setOrigin(0, 0.5)
      .setRotation(this.angle).setDepth(depth + d).setMask(mask);
    this.halo = layer(0);
    this.body = layer(0.1);
    this.core = layer(0.2).setBlendMode(add);
    this.gfx = scene.add.graphics().setBlendMode(add).setDepth(depth + 0.3).setMask(mask);
    this.sparks = scene.add.particles(0, 0, "px", {
      speed: { min: 8, max: 34 }, gravityY: -45, lifespan: { min: 350, max: 900 },
      scale: { start: 1.3, end: 0.3 }, alpha: { start: 1, end: 0 }, emitting: false, blendMode: "ADD",
    }).setDepth(depth + 0.4).setMask(mask);
    this.sparkAcc = 0;
    this.streaks = Array.from({ length: STREAKS }, () => ({
      at: Math.random(), side: (Math.random() - 0.5) * 1.3, len: 14 + Math.random() * 34, v: 260 + Math.random() * 320,
    }));
  }

  catch() {
    this.color = GOLD;
  }

  /** t: secondi da quando e' partito */
  update(t, dt) {
    const head = Math.min(1, t / SWEEP);
    const out = Phaser.Math.Clamp((t - (this.life - FADE)) / FADE, 0, 1);
    const open = 1 - out * out;
    const len = Math.max(1, this.len * head);
    const pulse = 1 + 0.07 * Math.sin(t * 38);
    const flash = Math.max(0, 1 - t / 0.35);     // piu' forte appena parte
    const size = (img, w, color, alpha) => img.setDisplaySize(len, Math.max(1, w * open)).setTint(color).setAlpha(alpha * (1 - out * 0.6));
    size(this.halo, this.half * 2 * (1.5 + 0.4 * flash), this.color, 0.4 + 0.25 * flash);
    size(this.body, this.half * 2 * pulse, this.color, 1);
    size(this.core, this.half * 0.8 * pulse, 0xffffff, 1);

    const g = this.gfx.clear();
    const at = (d, side) => [this.x + this.dx * d - this.dy * side, this.y + this.dy * d + this.dx * side];
    // bordi netti: si vede bene fin dove arriva
    for (const s of [-1, 1]) {
      g.lineStyle(2, this.color, 0.8 * open).lineBetween(...at(0, s * this.half * open), ...at(len, s * this.half * open));
    }
    for (const s of this.streaks) {
      s.at += (s.v * dt) / this.len;
      if (s.at > 1) s.at -= 1;
      const d = s.at * this.len;
      if (d > len) continue;
      const side = s.side * this.half * open;
      g.lineStyle(2, 0xffffff, 0.75 * open).lineBetween(...at(d, side), ...at(Math.min(len, d + s.len), side));
    }
    if (head < 1) {                              // fronte luminoso in testa
      const [x, y] = at(len, 0);
      g.fillStyle(this.color, 0.5).fillCircle(x, y, this.half * 1.5);
      g.fillStyle(0xffffff, 0.8).fillCircle(x, y, this.half * 0.8);
    }

    if (out > 0.5) return;
    this.sparkAcc += dt * SPARKS_PER_S * (1 + 3 * flash);
    this.sparks.setParticleTint(Math.random() < 0.4 ? 0xffffff : this.color);
    for (; this.sparkAcc >= 1; this.sparkAcc -= 1) {
      this.sparks.emitParticleAt(...at(Math.random() * len, (Math.random() * 2 - 1) * this.half), 1);
    }
  }

  destroy() {
    [this.halo, this.body, this.core, this.gfx, this.sparks].forEach((o) => o.destroy());
  }
}

/** come si legge la retta: il punto (0, q), poi un passo a destra e m in verticale */
export function drawSlope(g, q, step, up, alpha) {
  for (const [w, r, c] of [[5, 6, 0x2a0030], [2, 4, VIOLA]]) {
    g.lineStyle(w, c, alpha).fillStyle(c, alpha);
    if (up.y !== step.y) g.lineBetween(q.x, q.y, step.x, step.y).lineBetween(step.x, step.y, up.x, up.y);
    g.fillCircle(q.x, q.y, r);
    if (up.y !== step.y) g.fillCircle(up.x, up.y, r - 1);
  }
}
