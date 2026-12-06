import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H, DEPTH } from "../config/settings.js";
import { parseSympy } from "../math/sympyParse.js";
import { t } from "../core/i18n.js";
import { shadowText } from "../core/utils.js";
import MathEnemy from "../entities/enemies/MathEnemy.js";
import NetMatchScene from "./NetMatchScene.js";

const KEY_E = 2 * 8 + 4;        // keyboard_letters.png
const KEY_E_DOWN = 9 * 8 + 4;   // lo stesso tasto premuto
const RING_OUT = 0xffe68c;      // bordo dell'ombra di rianimazione: fuori
const RING_IN = 0x64dc64;       // dentro (e barra di avanzamento, croci)
const REVIVE_RANGE = 32;        // semiassi dell'ellisse in px (coop.py), il server li
const REVIVE_RANGE_Y = 18;      // ripete con REVIVE_INFO
const CROSS_EVERY = 0.05;       // s fra una crocetta e l'altra mentre si rianima
const WARNING_TIME = 1.2;       // s di preavviso prima che compaia un nemico

/** punto a caso dentro un'ellisse (semiassi rx, ry), uniforme sull'area */
function randomInEllipse(cx, cy, rx, ry) {
  const a = Math.random() * Math.PI * 2;
  const d = Math.sqrt(Math.random());
  return { x: cx + Math.cos(a) * rx * d, y: cy + Math.sin(a) * ry * d };
}

/** Coop online (multiplayer_coop_state.py): due giocatori contro ondate condivise di numeri
 *  ed equazioni. Ruoli complementari: uno ha + e ×, l'altro - e ÷, quindi molti nemici
 *  si risolvono solo insieme. Chi viene toccato va a terra e il compagno lo rianima
 *  tenendo premuto E vicino a lui; se cadono tutti e due, ondata persa ("ace"). */
export default class CoopScene extends NetMatchScene {
  constructor() {
    super("Coop");
  }

  create() {
    this.createNet();
    this.waveEnemies = new Map();  // eid -> { enemy: MathEnemy, tx, ty }
    this.warnings = [];            // { x, y, t, max, gfx, mark }
    this.downed = new Set();
    this.reviveBars = new Map();   // pid -> ratio
    this.reviveRange = REVIVE_RANGE;
    this.reviveRangeY = REVIVE_RANGE_Y;
    this.reviveHeld = false;
    this.spawnGfx = this.add.graphics().setDepth(DEPTH.floor);
    this.overlayGfx = this.add.graphics().setDepth(DEPTH.worldFx - 15);
    // grande ombra ellittica sotto il compagno caduto: e' esattamente la zona in cui il
    // server accetta la E (scarto fra i due player dentro l'ellisse di semiassi reviveRange
    // e reviveRangeY; il centro sta ai piedi, e lo scarto fra i piedi e' quello fra i centri)
    this.ringGfx = this.add.graphics().setDepth(DEPTH.floor + 1);
    // crocette verdi che salgono dall'ombra mentre qualcuno rianima
    if (!this.textures.exists("revive_cross")) {
      this.add.graphics()
        .fillStyle(0x1e5a1e, 1).fillRect(2, 0, 3, 7).fillRect(0, 2, 7, 3)
        .fillStyle(0x8cff8c, 1).fillRect(3, 1, 1, 5).fillRect(1, 3, 5, 1)
        .generateTexture("revive_cross", 7, 7)
        .destroy();
    }
    this.crossFx = this.add.particles(0, 0, "revive_cross", {
      speedY: { min: -38, max: -18 }, speedX: { min: -10, max: 10 }, accelerationY: -12,
      lifespan: { min: 700, max: 1100 }, alpha: { start: 1, end: 0 }, scale: { start: 1, end: 0.5 },
      emitting: false,
    }).setDepth(DEPTH.worldFx - 16);
    this.crossTimers = new Map();  // pid -> s alla prossima crocetta
    this.reviveHint = shadowText(this, 0, 0, "gold10", "").setOrigin(0.5, 0).setDepth(DEPTH.worldFx - 14);
    this.reviveHint.setVisible(false);
    this.eMarks = new Map();       // pid -> icona E sopra il compagno a terra
    this.roleText = this.add.bitmapText(W / 2, H - 14, "gold10",
      this.role === "add_mul" ? "+  ×" : this.role === "sub_div" ? "-  ÷" : "").setOrigin(0.5).setScrollFactor(0)
      .setDepth(DEPTH.hud).setAlpha(0.7);
    this.correctWhileDead = false;

    // E tenuto premuto = rianima (il server decide vicinanza e tempo)
    this.controls.h.onInteract = () => this.setRevive(true);
    this.controls.h.onInteractRelease = () => this.setRevive(false);
  }

  setRevive(on) {
    if (on === this.reviveHeld) return;
    this.reviveHeld = on;
    this.net.send("REVIVE", on ? 1 : 0);
  }

  onPauseOpen() {
    super.onPauseOpen();
    this.setRevive(false); // il rilascio di E non arriverebbe
  }

  statsData(rank, f) {
    return {
      mode: "coop", teamKills: Number(f[1]) || 0, wipes: Number(f[2]) || 0, revives: Number(f[3]) || 0,
      players: this.matchPlayers(rank),
    };
  }

  // --- messaggi ---

  handleMessage(type, f) {
    if (this.handleCommon(type, f)) return;
    const id = Number(f[0]);
    switch (type) {
      case "WAVE_SPAWN_POINTS": this.drawSpawnPoints(f[0] || ""); break;
      case "REVIVE_INFO":
        this.reviveRange = Number(f[0]) || REVIVE_RANGE;
        // server vecchio senza il semiasse verticale: era un cerchio
        this.reviveRangeY = Number(f[2]) || this.reviveRange;
        break;
      case "WAVE_SPAWN_WARNING": this.addWarning(Number(f[0]), Number(f[1]), Number(f[2]) || WARNING_TIME); break;
      case "SPAWN_WAVE_ENEMY": this.spawnWaveEnemy(id, f[2], Number(f[5]), Number(f[6])); break;
      case "WAVE_SNAPSHOT": this.onWaveSnapshot(f[0] || ""); break;
      case "WAVE_ENEMY_TAKE_VALUE": this.waveEnemyValue(id, f[1]); break;
      case "WAVE_ENEMY_SOLVED": this.removeWaveEnemy(id, true); break;
      case "WAVE_ENEMIES_CLEAR":
        for (const eid of [...this.waveEnemies.keys()]) this.removeWaveEnemy(eid, false);
        this.warnings.forEach((w) => { w.gfx.destroy(); w.mark.destroy(); });
        this.warnings = [];
        break;
      case "DOWN": this.setDown(id, true); break;
      case "REVIVED": this.setDown(id, false); break;
      case "REVIVE_PROGRESS": {
        const reviver = Number(f[1]);
        const ratio = Number(f[2]);
        if (reviver < 0 || !(ratio > 0)) this.reviveBars.delete(id);
        else this.reviveBars.set(id, ratio);
        break;
      }
      case "DEATH": this.setDown(id, true); break;          // squadra spazzata via
      case "PLAYER_ALIVE": this.setDown(id, false); break;  // rinascita dopo l'ace
      default: break;
    }
  }

  drawSpawnPoints(text) {
    this.spawnGfx.clear();
    for (const entry of text.split(";").filter(Boolean)) {
      const [x, y] = entry.split(",").map(Number);
      this.spawnGfx.fillStyle(0x000000, 0.15).fillEllipse(x, y + 4, 22, 9);
      this.spawnGfx.lineStyle(1, 0x501414, 0.35).strokeEllipse(x, y + 4, 22, 9);
    }
  }

  addWarning(x, y, time) {
    const gfx = this.add.graphics().setDepth(DEPTH.worldFx - 25);
    const mark = this.add.bitmapText(x, y - 1, "gold16", "!").setOrigin(0.5).setTint(0xff3c3c).setDepth(DEPTH.worldFx - 24).setVisible(false);
    this.warnings.push({ x, y, t: time, max: time, gfx, mark });
  }

  spawnWaveEnemy(eid, str, x, y) {
    const expr = parseSympy(str);
    if (!expr || this.waveEnemies.has(eid)) return;
    const enemy = new MathEnemy(this, x, y, expr, 1);
    this.waveEnemies.set(eid, { enemy, tx: x, ty: y });
  }

  onWaveSnapshot(text) {
    for (const entry of text.split(";").filter(Boolean)) {
      const [eid, x, y] = entry.split(",").map(Number);
      const we = this.waveEnemies.get(eid);
      if (we && Number.isFinite(x) && Number.isFinite(y)) { we.tx = x; we.ty = y; }
    }
  }

  waveEnemyValue(eid, str) {
    const we = this.waveEnemies.get(eid);
    const expr = parseSympy(str);
    if (!we || !expr) return;
    const e = we.enemy;
    e.expr = expr;
    e.refresh();
    this.tweens.add({ targets: e.text, scale: { from: 1.35, to: 1 }, duration: 140 });
    // risolto (lo decide il server: qui solo il colore, poi arriva WAVE_ENEMY_SOLVED)
    if (expr.isSolved()) { e.solved = true; e.text.setColor(0x2e6b1f); }
  }

  removeWaveEnemy(eid, solved) {
    const we = this.waveEnemies.get(eid);
    if (!we) return;
    if (solved) this.debrisFx.explode(8, we.enemy.x, we.enemy.y);
    we.enemy.destroy();
    this.waveEnemies.delete(eid);
  }

  setDown(pid, down) {
    if (down) this.downed.add(pid);
    else { this.downed.delete(pid); this.reviveBars.delete(pid); }
    if (pid === this.myId) {
      if (down) {
        this.player.startDeath();
        this.charging = { add: null, sub: null };
        this.stopInput();
        this.setRevive(false);
      } else {
        this.player.revive();
      }
    } else {
      const o = this.others.get(pid);
      if (o) {
        o.dead = down;
        if (down) o.player.startDeath();
        else o.player.revive();
      }
    }
  }

  // --- ciclo ---

  updateMode(dt) {
    // nemici: verso la posizione dello snapshot (30 Hz), con un leggero ammorbidimento
    const k = Math.min(1, dt * 15);
    for (const we of this.waveEnemies.values()) {
      const e = we.enemy;
      e.x += (we.tx - e.x) * k;
      e.y += (we.ty - e.y) * k;
      e.place();
    }

    for (const w of this.warnings) {
      w.t -= dt;
      const r = 4 + 12 * Math.max(0, w.t / w.max);
      w.gfx.clear().lineStyle(2, 0xff3c3c, 0.8).strokeCircle(w.x, w.y, r);
      w.mark.setVisible(w.t <= 0.5);
    }
    this.warnings = this.warnings.filter((w) => {
      if (w.t > 0) return true;
      w.gfx.destroy();
      w.mark.destroy();
      return false;
    });

    // compagni a terra: grande ombra di rianimazione sotto il corpo, E sopra (anche dal
    // bordo dello schermo), crocette verdi e barra mentre lo si rianima
    const g = this.overlayGfx.clear();
    const ring = this.ringGfx.clear();
    const cam = this.cameras.main;
    const now = this.time.now;
    const pulse = 0.5 + 0.5 * Math.sin(now / 160);
    const me = this.player.center;
    let hintAt = null;
    for (const [pid, mark] of this.eMarks) {
      if (!this.downed.has(pid)) { mark.destroy(); this.eMarks.delete(pid); }
    }
    for (const pid of this.crossTimers.keys()) {
      if (!this.reviveBars.has(pid)) this.crossTimers.delete(pid);
    }
    for (const pid of this.downed) {
      if (pid === this.myId) continue;
      const p = this.playerOf(pid);
      if (!p) continue;
      const c = p.center;
      const rx = this.reviveRange;
      const ry = this.reviveRangeY;
      const fx = c.x;
      const fy = p.hitbox.bottom - 1;  // l'ombra sta ai piedi
      const dx = (me.x - c.x) / rx;
      const dy = (me.y - c.y) / ry;
      const inside = !this.player.isDead && dx * dx + dy * dy <= 1;
      const ratio = Math.min(1, this.reviveBars.get(pid) || 0);

      // ombra: due ellissi scure una dentro l'altra (sfumata verso il centro), bordo
      // giallo che pulsa da fuori, verde fermo da dentro
      ring.fillStyle(inside ? RING_IN : 0x000000, 0.24).fillEllipse(fx, fy, rx * 2, ry * 2);
      ring.fillStyle(0x000000, 0.18).fillEllipse(fx, fy, rx * 1.3, ry * 1.3);
      if (inside) ring.lineStyle(2, RING_IN, 0.95).strokeEllipse(fx, fy, rx * 2, ry * 2);
      else ring.lineStyle(1.5, RING_OUT, 0.35 + 0.45 * pulse).strokeEllipse(fx, fy, rx * 2, ry * 2);

      // rianimazione in corso: crocette che salgono dall'ombra e barra sopra la testa
      if (ratio > 0) {
        let tc = (this.crossTimers.get(pid) ?? 0) - dt;
        while (tc <= 0) {
          const pt = randomInEllipse(fx, fy, rx * 0.85, ry * 0.85);
          this.crossFx.emitParticleAt(pt.x, pt.y, 1);
          tc += CROSS_EVERY;
        }
        this.crossTimers.set(pid, tc);
        const x = Math.round(p.sprite.x - 12);
        const y = Math.round(NetMatchScene.headY(p) - 2);
        g.fillStyle(0x282828, 0.8).fillRect(x, y, 24, 4);
        g.fillStyle(RING_IN, 1).fillRect(x, y, Math.round(24 * ratio), 4);
      }
      if (inside && ratio === 0) hintAt = { x: fx, y: fy + ry + 2 };

      let mark = this.eMarks.get(pid);
      if (!mark) {
        mark = this.add.image(0, 0, "keys", KEY_E).setScrollFactor(0).setDepth(DEPTH.hud - 1);
        this.eMarks.set(pid, mark);
      }
      const sx = Phaser.Math.Clamp(p.sprite.x - cam.worldView.x, 12, W - 12);
      const sy = Phaser.Math.Clamp(NetMatchScene.headY(p) - 8 - cam.worldView.y, 12, H - 12);
      mark.setPosition(Math.round(sx), Math.round(sy));
      if (!inside) {
        // lontano: lampeggia, "vieni qui"
        mark.setFrame(KEY_E).setScale(1).setVisible(Math.floor(now / 300) % 2 === 0);
      } else if (this.reviveHeld || ratio > 0) {
        // la stai tenendo: tasto giu' fisso
        mark.setFrame(KEY_E_DOWN).setScale(1.25).setVisible(true);
      } else {
        // dentro ma non premuta: il tasto si "preme" da solo, "premi ora"
        mark.setFrame(Math.floor(now / 250) % 2 === 0 ? KEY_E : KEY_E_DOWN).setScale(1.25).setVisible(true);
      }
    }
    if (hintAt) {
      this.reviveHint.setText(t(this.controls.isTouch ? "web.revive_hold_touch" : "web.revive_hold"))
        .setPosition(Math.round(hintAt.x), Math.round(hintAt.y)).setVisible(true);
    } else {
      this.reviveHint.setVisible(false);
    }

    // bottone E su telefono: solo vicino a un compagno a terra
    const near = !this.player.isDead && [...this.downed].some((pid) => {
      const p = this.playerOf(pid);
      if (pid === this.myId || !p) return false;
      const dx = (p.center.x - me.x) / (this.reviveRange + 20);
      const dy = (p.center.y - me.y) / (this.reviveRangeY + 20);
      return dx * dx + dy * dy <= 1;
    });
    this.controls.update(near);
    if (!near && this.reviveHeld && this.controls.isTouch) this.setRevive(false);
  }
}

