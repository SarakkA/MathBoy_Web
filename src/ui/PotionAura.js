import { AURA } from "../entities/Bullet.js";
import { flake } from "./cardFx.js";

// Effetto attorno al player quando una pozione del Survivor e' attiva.
// Due strati, uno dietro e uno davanti al player, cosi' l'effetto lo avvolge: i punti sull'ovale
// a terra con sin < 0 sono piu' lontani e finiscono dietro.
// Tutto in coordinate relative ai piedi, quindi segue il player mentre cammina.

const IGNITE = 0.45;      // s: l'effetto cresce e parte un'onda a terra
const ENDING = 2;         // s: negli ultimi secondi l'effetto lampeggia
const BODY_H = 30;        // px: altezza del player sopra i piedi
// ovale a terra (semiassi): con piu' pozioni insieme uno dentro l'altro
const RX = { ice: 20, fire: 16, electric: 15 };
const FLATTEN = 0.42;
const TINT = { ice: 0xc4e6ff, fire: 0xffc890, electric: 0xfff3a0 };
const ORDER = ["ice", "fire", "electric"];   // dall'esterno all'interno; la tinta e' dell'ultima attiva

const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

export default class PotionAura {
  constructor(scene, player) {
    this.player = player;
    this.back = scene.add.graphics();
    this.front = scene.add.graphics();
    this.t = 0;
    this.kinds = {};
    for (const k of ORDER) this.kinds[k] = { age: 0, parts: [], acc: 0, waves: [], wasLeft: 0 };
    this.bolts = [];
    this.boltWait = 0;
    this.tinted = false;
    // cristalli fissi attorno all'ovale: angolo, altezza, inclinazione
    this.crystals = Array.from({ length: 13 }, (_, i) => ({ a: ((i + rand(-0.25, 0.25)) / 13) * TAU, h: rand(5, 11), lean: rand(-2, 2) }));
  }

  /** timers: { ice, electric, fire } secondi rimasti */
  update(dt, timers) {
    const p = this.player;
    this.back.clear();
    this.front.clear();
    this.t += dt;
    const active = p.isDead ? [] : ORDER.filter((k) => timers[k] > 0);
    for (const k of ORDER) {
      const s = this.kinds[k];
      if (!active.includes(k)) { s.age = 0; s.parts = []; s.waves = []; s.wasLeft = 0; continue; }
      if (timers[k] > s.wasLeft) s.waves.push(0);   // pozione appena raccolta, anche se era gia' attiva
      s.wasLeft = timers[k];
      s.age += dt;
    }
    if (!active.length) {
      this.bolts = [];
      if (this.tinted) { p.sprite.clearTint(); this.tinted = false; }
      return;
    }

    const x = Math.round(p.hitbox.centerX);
    const y = Math.round(p.hitbox.bottom - 2);
    this.back.setPosition(x, y).setDepth(p.hitbox.bottom - 0.02);
    this.front.setPosition(x, y).setDepth(p.hitbox.bottom + 0.02);

    for (const k of active) {
      const left = timers[k];
      // negli ultimi secondi si spegne a scatti, sempre piu' fitti
      const ending = left < ENDING && Math.sin((ENDING - left) ** 2 * 14) < -0.1;
      const power = Math.min(1, this.kinds[k].age / IGNITE) * (ending ? 0.3 : 1);
      this[k](this.kinds[k], dt, power);
      this.drawWaves(this.kinds[k], dt, k);
    }
    p.sprite.setTint(this.tintFor(active[active.length - 1]));
    this.tinted = true;
  }

  /** il ghiaccio colora e basta, il fuoco pulsa, l'elettrico sfarfalla */
  tintFor(kind) {
    if (kind === "ice") return TINT.ice;
    if (kind === "fire") return Math.sin(this.t * 9) > -0.2 ? TINT.fire : 0xffdcb4;
    return Math.sin(this.t * 37) > -0.3 ? TINT.electric : 0xffffff;
  }

  /** strato giusto per un punto dell'ovale */
  layer(angle) {
    return Math.sin(angle) < 0 ? this.back : this.front;
  }

  glow(color, rx, power) {
    const k = rx * (1 + 0.06 * Math.sin(this.t * 3));
    this.back.fillStyle(color, 0.2 * power).fillEllipse(0, 0, k * 2.5, k * 2.5 * FLATTEN);
    this.back.fillStyle(color, 0.32 * power).fillEllipse(0, 0, k * 1.8, k * 1.8 * FLATTEN);
  }

  /** onda che si allarga a terra quando si raccoglie la pozione */
  drawWaves(s, dt, kind) {
    s.waves = s.waves.map((w) => w + dt / IGNITE).filter((w) => w < 1);
    for (const w of s.waves) {
      const r = 8 + 34 * (1 - (1 - w) ** 2);
      this.back.lineStyle(3, AURA[kind], 0.5 * (1 - w)).strokeEllipse(0, 0, r * 2, r * 2 * FLATTEN);
      this.back.lineStyle(1, 0xffffff, 0.9 * (1 - w)).strokeEllipse(0, 0, r * 2, r * 2 * FLATTEN);
    }
  }

  /** nuove particelle a ritmo costante; s.parts invecchiano e spariscono */
  emit(s, dt, perSecond, make) {
    s.acc += dt * perSecond;
    while (s.acc >= 1) { s.acc -= 1; s.parts.push({ t: 0, ...make() }); }
    for (const q of s.parts) q.t += dt;
    s.parts = s.parts.filter((q) => q.t < q.life);
  }

  // --- ghiaccio: lastra con i cristalli tutto attorno e neve che turbina ---
  ice(s, dt, power) {
    const rx = RX.ice;
    this.glow(0x5ac0ff, rx, power * 1.4);
    for (const c of this.crystals) {
      const g = this.layer(c.a);
      const x = Math.round(Math.cos(c.a) * rx);
      const y = Math.round(Math.sin(c.a) * rx * FLATTEN);
      const h = Math.round(c.h * power);
      if (h < 2) continue;
      g.fillStyle(0x5aaae6, 0.85).fillTriangle(x - 2, y + 1, x + 3, y + 1, x + c.lean, y - h);
      g.fillStyle(0xe6f8ff, 0.95).fillTriangle(x - 2, y + 1, x, y + 1, x + c.lean, y - h);
    }
    this.emit(s, dt, 26 * power, () => ({
      life: rand(1, 1.7), a: rand(0, TAU), spin: rand(1.6, 3), r: rand(9, 22), h: rand(22, 38), size: Phaser.Math.Between(0, 3),
    }));
    for (const q of s.parts) {
      const k = q.t / q.life;
      const a = q.a + q.spin * q.t;
      const g = this.layer(a).fillStyle(0xf0fbff, Math.min(1, 4 * k, 2.5 * (1 - k)) * power);
      const x = Math.round(Math.cos(a) * q.r);
      const y = Math.round(Math.sin(a) * q.r * FLATTEN - q.h * (1 - k));
      // davanti al player solo fiocchi piccoli: non devono coprirgli la faccia
      const size = g === this.front ? Math.min(q.size, 1) : q.size;
      if (size === 0) g.fillRect(x, y, 2, 2);
      else flake(g, x, y, size);
    }
  }

  // --- fuoco: corona di lingue di fiamma ai piedi e braci che salgono ---
  fire(s, dt, power) {
    const rx = RX.fire;
    this.glow(AURA.fire, rx, power * (0.85 + 0.15 * Math.sin(this.t * 11)));
    const n = 22;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const g = this.layer(a);
      const x = Math.round(Math.cos(a) * rx);
      const y = Math.round(Math.sin(a) * rx * FLATTEN);
      const noise = 0.6 + 0.25 * Math.sin(this.t * 11 + i * 2.1) + 0.15 * Math.sin(this.t * 17 - i * 3.7);
      // dietro piu' alte; davanti basse, per non coprire il player
      const h = Math.max(2, Math.round((Math.sin(a) < 0 ? 19 : 10) * noise * power));
      const lick = Math.round(1.5 * Math.sin(this.t * 8 + i));   // la punta ondeggia
      for (const [color, w, k] of [[0xe63c14, 5, 1], [0xff8c28, 3, 0.72], [0xffe678, 1, 0.42]]) {
        const hk = Math.max(1, Math.round(h * k));
        const tip = Math.ceil(hk / 3);
        g.fillStyle(color, 0.8);
        g.fillRect(x - (w - 1) / 2, y - hk + tip, w, hk - tip + 1);
        g.fillRect(x - Math.max(0, (w - 3) / 2) + lick, y - hk, Math.max(1, w - 2), tip);
      }
    }
    this.emit(s, dt, 34 * power, () => ({
      life: rand(0.5, 1.1), a: rand(0, TAU), r: rand(6, 20), v: rand(26, 52), sway: rand(0, TAU),
      size: Math.random() < 0.35 ? 3 : 2, color: Phaser.Utils.Array.GetRandom([0xff8c28, 0xffc83c, 0xff5a1e, 0xfff0a0]),
    }));
    for (const q of s.parts) {
      const k = q.t / q.life;
      const x = Math.round(Math.cos(q.a) * q.r * (1 - 0.35 * k) + 2 * Math.sin(q.sway + q.t * 9));
      const y = Math.round(Math.sin(q.a) * q.r * FLATTEN - 4 - q.v * q.t);
      const g = this.layer(q.a);
      const size = k > 0.6 || g === this.front ? 1 : q.size;   // davanti piccole: non coprono la faccia
      g.fillStyle(q.color, (1 - k * k) * power).fillRect(x, y, size, size);
    }
  }

  // --- elettrico: saette che girano attorno al corpo, archi a terra e scintille ---
  electric(s, dt, power) {
    const rx = RX.electric;
    this.glow(AURA.electric, rx, power * (1.1 + 0.4 * Math.sin(this.t * 37)));
    this.boltWait -= dt;
    if (this.boltWait <= 0) {
      this.boltWait = rand(0.03, 0.09);
      this.bolts.push(Math.random() < 0.6 ? this.bodyBolt(rx) : this.groundBolt(rx + 5));
    }
    for (const b of this.bolts) {
      b.t += dt;
      // piena per meta' della vita, poi svanisce
      const a = Phaser.Math.Clamp(2 * (1 - b.t / b.life), 0, 1) * power;
      const g = this.layer(b.a);
      g.lineStyle(3, 0xffc800, 0.7 * a).strokePoints(b.pts);
      g.lineStyle(1, 0xfffff0, a).strokePoints(b.pts);
    }
    this.bolts = this.bolts.filter((b) => b.t < b.life);
    this.emit(s, dt, 44 * power, () => {
      const a = rand(0, TAU);
      return { life: rand(0.2, 0.5), a, x: Math.cos(a) * rand(6, 14), y: -rand(0, BODY_H), vx: Math.cos(a) * rand(20, 60), vy: rand(-50, 10) };
    });
    for (const q of s.parts) {
      const k = q.t / q.life;
      const x = Math.round(q.x + q.vx * q.t);
      const y = Math.round(q.y + q.vy * q.t + 70 * q.t * q.t);
      this.layer(q.a).fillStyle(k < 0.4 ? 0xffffff : 0xffe65a, (1 - k) * power).fillRect(x, y, k < 0.5 ? 2 : 1, k < 0.5 ? 2 : 1);
    }
  }

  /** saetta che dai piedi sale avvolgendo il corpo */
  bodyBolt(rx) {
    const a = rand(0, TAU);
    const sweep = rand(-1.6, 1.6);
    const top = rand(BODY_H * 0.6, BODY_H + 4);
    const steps = 6;
    const pts = Array.from({ length: steps + 1 }, (_, i) => {
      const k = i / steps;
      return { x: Math.round(Math.cos(a + sweep * k) * rx * (1 - 0.3 * k) + (i % 2 ? 1 : -1) * rand(1, 4)), y: Math.round(Math.sin(a) * rx * FLATTEN - top * k + rand(-2, 2)) };
    });
    return { a, pts, t: 0, life: rand(0.14, 0.26) };
  }

  /** arco che corre sul bordo dell'ovale a terra */
  groundBolt(rx) {
    const a = rand(0, TAU);
    const steps = 6;
    const pts = Array.from({ length: steps + 1 }, (_, i) => {
      const b = a + ((i - steps / 2) / steps) * 1.8;
      return { x: Math.round(Math.cos(b) * rx + rand(-2, 2)), y: Math.round(Math.sin(b) * rx * FLATTEN + rand(-2, 2)) };
    });
    return { a, pts, t: 0, life: rand(0.14, 0.28) };
  }
}
