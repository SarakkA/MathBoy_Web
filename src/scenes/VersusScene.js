import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H, DEPTH } from "../config/settings.js";
import { parseSympy } from "../math/sympyParse.js";
import MathText from "../ui/mathText.js";
import FireZone from "../ui/FireZone.js";
import { shadowText } from "../core/utils.js";
import { t } from "../core/i18n.js";
import NetMatchScene from "./NetMatchScene.js";

const SPEED_CAP = 130;          // velocita' massima dopo i bonus da respawn (bullet.py)
const RESPAWN_BONUS = 1.18;
const CHEST_FRAME_TIME = 0.15;
const POWERUP_BOUNCES = [[0.34, 20], [0.18, 7], [0.10, 2]]; // (durata, altezza): versus_chest.py
const POWERUP_ICON = { move_speed: 0, bullet_speed: 1, ice: 2 }; // frame in upgrade_icons.png
const BLINK_TIME = 3;
const FIRE_BURN_TIME = 2;       // secondi nel fuoco prima di morire (fury.py)
const BURN_TINT = 0xff7a3a;
const BURN_BAR_W = 120;
const EDGE_PAD = 12;            // px tra il bordo dello schermo e un'equazione fuori schermo (c'e' la freccia)
const EDGE_ARROW = 6;           // lunghezza della freccia che punta al giocatore fuori schermo

/** Versus online (multiplayer_state3.py): ognuno ha un'equazione sopra la testa e la
 *  risolve sparando all'avversario. Chi risolve l'equazione dell'altro fa una kill;
 *  dopo 5 s il morto rinasce con un'equazione piu' difficile e un po' piu' veloce.
 *  Forzieri con equazioni lasciano power-up (velocita', proiettili veloci, ghiaccio,
 *  oppure un'operazione sulla propria equazione). */
export default class VersusScene extends NetMatchScene {
  constructor() {
    super("Versus");
  }

  create() {
    this.createNet();
    this.equations = new Map();   // pid -> MathText
    this.exprs = new Map();       // pid -> Equation (solo da mostrare: decide il server)
    this.chests = new Map();      // cid -> { sprite, text, x, y, opening, t }
    this.powerups = new Map();    // puid -> { obj, shadow, x, y, ox, oy, t, life }
    this.buffs = {};              // kind -> secondi rimanenti (solo i propri)
    this.buffIcons = [];
    this.buffKey = "";
    this.fireZone = null;         // furia dell'arena: il fuoco che stringe
    this.burning = new Set();     // pid di chi sta bruciando (lo dice il server)
    this.burnStart = 0;           // performance.now() di quando ha iniziato a bruciare il proprio player
    // equazioni degli altri tenute sul bordo quando sono fuori schermo: si sistemano dopo che
    // la camera ha seguito il player (followupdate), cosi' il bordo e' quello del frame disegnato
    this.edgeArrows = this.add.graphics().setDepth(DEPTH.worldFx - 20);
    const cam = this.cameras.main;
    cam.on("followupdate", this.pinEquations, this);
    this.events.once("shutdown", () => cam.off("followupdate", this.pinEquations, this));
    this.net.send("SEND_ME_EQ");
  }

  // --- equazioni sopra i giocatori ---

  setEquation(pid, str, { pop = false, onlyIfMissing = false } = {}) {
    if (onlyIfMissing && this.equations.has(pid)) return;
    const expr = parseSympy(str);
    if (!expr) return;
    this.exprs.set(pid, expr);
    let text = this.equations.get(pid);
    if (!text) {
      text = new MathText(this, 0, 0).setDepth(DEPTH.worldFx - 20);
      this.equations.set(pid, text);
    }
    text.setValue(expr);
    if (pop) this.tweens.add({ targets: text, scale: { from: 1.35, to: 1 }, duration: 140 });
  }

  /** posto dell'equazione: sopra la testa del giocatore */
  static eqPos(p, text) {
    return { x: Math.round(p.sprite.x), y: Math.round(NetMatchScene.headY(p) - 2 - text.textH / 2) };
  }

  /** le equazioni degli altri non escono dallo schermo: restano sul bordo dalla parte in cui
   *  sta il giocatore (con una freccia verso di lui), cosi' sulla mappa grande dell'arena si
   *  sa sempre dove sono. Il blocco e' un semplice clamp nella vista: appena il giocatore
   *  rientra l'equazione torna a seguirlo sopra la testa, senza scatti */
  pinEquations() {
    const v = this.cameras.main.worldView;
    const g = this.edgeArrows.clear();
    for (const [pid, text] of this.equations) {
      if (pid === this.myId || !text.visible) continue;
      const p = this.playerOf(pid);
      if (!p) continue;
      const { x, y } = VersusScene.eqPos(p, text);
      const hw = text.textW / 2 + EDGE_PAD;
      const hh = text.textH / 2 + EDGE_PAD;
      const px = Phaser.Math.Clamp(x, v.x + hw, v.right - hw);
      const py = Phaser.Math.Clamp(y, v.y + hh, v.bottom - hh);
      text.setPosition(Math.round(px), Math.round(py));

      // freccia sul bordo, verso il giocatore, solo se e' davvero fuori schermo
      const cx = p.hitbox.centerX;
      const cy = p.hitbox.centerY;
      if (v.contains(cx, cy)) continue;
      const dx = cx - px;
      const dy = cy - py;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const tx = Phaser.Math.Clamp(cx, v.x + 2, v.right - 2);
      const ty = Phaser.Math.Clamp(cy, v.y + 2, v.bottom - 2);
      const bx = tx - ux * EDGE_ARROW;
      const by = ty - uy * EDGE_ARROW;
      const pts = [tx, ty, bx - uy * 4, by + ux * 4, bx + uy * 4, by - ux * 4];
      g.fillStyle(0x3c1e0a, 0.8).fillTriangle(pts[0] + 1, pts[1] + 1, pts[2] + 1, pts[3] + 1, pts[4] + 1, pts[5] + 1)
        .fillStyle(0xfff0a0, 0.9).fillTriangle(...pts);
    }
  }

  // --- messaggi ---

  handleMessage(type, f) {
    if (this.handleCommon(type, f)) return;
    const pid = Number(f[0]);
    switch (type) {
      case "SPAWN_EQ": this.setEquation(pid, f[1], { onlyIfMissing: true }); break;
      case "NEW_EQ": this.setEquation(pid, f[1]); break;
      case "TAKE_VALUE": this.setEquation(pid, f[1], { pop: true }); break;
      case "DEATH": this.onDeath(pid); break;
      case "PLAYER_ALIVE": this.onAlive(pid); break;
      case "SPAWN_CHEST": this.spawnChest(pid, Number(f[1]), Number(f[2]), f[3]); break;
      case "CHEST_TAKE_VALUE": this.chestValue(pid, f[1]); break;
      case "CHEST_OPENED": this.openChest(pid); break;
      case "SPAWN_POWERUP": this.spawnPowerup(f); break;
      case "POWERUP_TAKEN": this.removePowerup(pid, true); break;
      case "POWERUP_EXPIRED": this.removePowerup(pid, false); break;
      case "BUFF_START": this.onBuff(pid, f[1], Number(f[2]), Number(f[3])); break;
      case "BUFF_END": this.onBuffEnd(pid, f[1]); break;
      case "FURY_START": this.startFury(f); break;
      case "BURNING": this.setBurning(pid, f[1] === "1"); break;
      case "PLAYER_SLOWED":
        // il server rallenta chi e' colpito da un proiettile di ghiaccio: lo applico anche
        // alla predizione locale, cosi' il proprio player non "scatta" indietro
        if (pid === this.myId) this.slowTimer = Number(f[1]) || 3;
        break;
      default: break;
    }
  }

  onDeath(pid) {
    this.setBurning(pid, false);
    if (pid === this.myId) {
      this.player.startDeath();
      this.charging = { add: null, sub: null };
      this.stopInput();
    } else {
      const o = this.others.get(pid);
      if (o) { o.dead = true; o.player.startDeath(); }
    }
  }

  onAlive(pid) {
    if (pid === this.myId) {
      this.player.revive();
      this.baseSpeed = Math.min(SPEED_CAP, Math.floor(this.baseSpeed * RESPAWN_BONUS));
    } else {
      const o = this.others.get(pid);
      if (o) { o.dead = false; o.player.revive(); }
    }
  }

  // --- forzieri ---

  spawnChest(cid, x, y, eq) {
    if (this.chests.has(cid) || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const sprite = this.add.sprite(x, y, "chest", 0).setDepth(y);
    const text = new MathText(this, x, y - 20).setDepth(DEPTH.worldFx - 20);
    const chest = { sprite, text, x, y, opening: false, t: 0 };
    this.chests.set(cid, chest);
    this.chestValue(cid, eq);
  }

  chestValue(cid, eq) {
    const chest = this.chests.get(cid);
    const expr = parseSympy(eq);
    if (!chest || !expr) return;
    chest.text.setValue(expr);
    chest.text.setY(chest.y - 10 - chest.text.textH / 2);
    this.tweens.add({ targets: chest.text, scale: { from: 1.3, to: 1 }, duration: 140 });
  }

  openChest(cid) {
    const chest = this.chests.get(cid);
    if (!chest) return;
    chest.opening = true;
    chest.t = 0;
    chest.text.setVisible(false);
  }

  // --- power-up ---

  spawnPowerup(f) {
    const [puid, kind, x, y, ox, oy, label, life] = f;
    const id = Number(puid);
    let obj;
    if (POWERUP_ICON[kind] !== undefined) {
      obj = this.add.image(0, 0, "upgrade_icons", POWERUP_ICON[kind]);
    } else {
      // pickup "equazione": l'operazione scritta grande, da leggere da lontano
      obj = this.add.container(0, 0, [
        this.add.bitmapText(1, 1, "gold16", label || "?").setOrigin(0.5).setTint(0x3c1e0a),
        this.add.bitmapText(0, 0, "gold16", label || "?").setOrigin(0.5).setTint(0xfff0a0),
      ]);
    }
    const shadow = this.add.ellipse(0, 0, 12, 4, 0x000000, 0.3).setDepth(DEPTH.shadow);
    this.powerups.set(id, { obj, shadow, x: Number(x), y: Number(y), ox: Number(ox), oy: Number(oy), t: 0, life: Number(life) || 15 });
  }

  removePowerup(id, taken) {
    const pu = this.powerups.get(id);
    if (!pu) return;
    if (taken) this.coinSound.play();
    pu.obj.destroy();
    pu.shadow.destroy();
    this.powerups.delete(id);
  }

  /** rimbalzo scriptato dall'origine (il forziere) al punto di riposo deciso dal server */
  powerupPose(pu) {
    const first = POWERUP_BOUNCES[0][0];
    const k = Math.min(1, pu.t / first);
    const x = pu.ox + (pu.x - pu.ox) * k;
    const y = pu.oy + (pu.y - pu.oy) * k;
    let rest = pu.t;
    for (const [dur, height] of POWERUP_BOUNCES) {
      if (rest < dur) { const u = rest / dur; return [x, y, 4 * height * u * (1 - u)]; }
      rest -= dur;
    }
    return [x, y, 0];
  }

  // --- buff ---

  onBuff(pid, kind, duration, mult) {
    if (pid !== this.myId) return;
    this.buffs[kind] = duration || 10;
    if (kind === "move_speed") this.speedMult = mult || 1.35;
  }

  onBuffEnd(pid, kind) {
    if (pid !== this.myId) return;
    delete this.buffs[kind];
    if (kind === "move_speed") this.speedMult = 1;
  }

  // --- furia dell'arena (MathBoy2/src/network/fury.py) ---

  /** FURY_START|cx|cy|r0|r1|hold|shrink|move_mult */
  startFury(f) {
    if (this.fireZone) return;
    const [cx, cy, r0, r1, hold, shrink, mult] = f.map(Number);
    if (![cx, cy, r0, r1].every(Number.isFinite)) return;
    this.fury = true;
    this.furyMult = mult || 1.4;
    this.fireZone = new FireZone(this, { cx, cy, r0, r1, hold: hold || 0, shrink: shrink || 0,
      startAt: this.msgAt });

    // fiamme sui giocatori che bruciano
    this.burnFx = this.add.particles(0, 0, "px", {
      speedY: { min: -50, max: -20 }, speedX: { min: -12, max: 12 }, lifespan: { min: 250, max: 500 },
      scale: { start: 1.8, end: 0.3 }, alpha: { start: 1, end: 0 },
      tint: [0xffe066, 0xffb02e, 0xff4a1a], emitting: false,
    }).setDepth(DEPTH.worldFx - 10);

    // velo rosso a schermo per tutta la furia
    this.furyVeil = this.add.rectangle(0, 0, W, H, 0xff2a10, 0.04).setOrigin(0)
      .setScrollFactor(0).setDepth(DEPTH.hud - 1);

    // annuncio: "FURIA!" grande e l'invito a restare nella zona
    const cam = this.cameras.main;
    cam.shake(300, 0.008);
    cam.flash(250, 255, 60, 20);
    const title = this.add.bitmapText(W / 2, H / 2 - 60, "gold48", t("web.fury")).setOrigin(0.5)
      .setScrollFactor(0).setDepth(DEPTH.overlay).setTint(0xff6a3a);
    const hint = shadowText(this, W / 2, H / 2 - 28, "gold16", t("web.fury_hint")).setOrigin(0.5, 0.5)
      .setScrollFactor(0).setDepth(DEPTH.overlay);
    this.tweens.add({ targets: title, scale: { from: 2.2, to: 1 }, duration: 260, ease: "Back.easeOut" });
    this.tweens.add({
      targets: [title, hint.main, hint.shadow], alpha: 0, delay: 2200, duration: 500,
      onComplete: () => { title.destroy(); hint.destroy(); },
    });

    // barra "Stai bruciando!" (nascosta finche' non si brucia)
    this.burnBar = this.add.graphics().setScrollFactor(0).setDepth(DEPTH.hud).setVisible(false);
    this.burnText = shadowText(this, W / 2, H - 62, "gold16", t("web.burning")).setOrigin(0.5, 0.5)
      .setScrollFactor(0).setDepth(DEPTH.hud).setAlpha(0);
    this.burnText.main.setTint(0xff6a3a);
  }

  setBurning(pid, on) {
    if (on === this.burning.has(pid)) return;
    if (on) this.burning.add(pid);
    else {
      this.burning.delete(pid);
      this.playerOf(pid)?.sprite.clearTint();
    }
    if (pid === this.myId) {
      this.burnStart = this.msgAt ?? performance.now();
      if (on) this.cameras.main.shake(150, 0.004);
    }
  }

  updateFury(dt) {
    if (!this.fireZone) return;
    this.fireZone.update(dt);
    this.furyVeil.setAlpha(0.035 + 0.01 * Math.sin(this.time.now / 400));

    // chi brucia lampeggia arancio e fa fiamme ai piedi
    const blink = Math.floor(this.time.now / 120) % 2 === 0;
    for (const pid of this.burning) {
      const p = this.playerOf(pid);
      if (!p) continue;
      if (blink) p.sprite.setTint(BURN_TINT); else p.sprite.clearTint();
      this.burnFx.explode(1, p.hitbox.centerX + (Math.random() - 0.5) * 12, p.hitbox.bottom - Math.random() * 10);
    }

    // proprio player: barra che si svuota nei 2 s prima di morire
    const me = this.burning.has(this.myId);
    this.burnBar.setVisible(me);
    this.burnText.setAlpha(me ? 0.7 + 0.3 * Math.sin(this.time.now / 80) : 0);
    if (me) {
      const k = Math.max(0, 1 - (performance.now() - this.burnStart) / 1000 / FIRE_BURN_TIME);
      const x = (W - BURN_BAR_W) / 2;
      const y = H - 50;
      this.burnBar.clear()
        .fillStyle(0x191919, 0.8).fillRect(x - 2, y - 2, BURN_BAR_W + 4, 10)
        .fillStyle(0xff4a1a, 1).fillRect(x, y, Math.round(BURN_BAR_W * k), 6);
    }
  }

  // --- ciclo ---

  updateMode(dt) {
    this.updateFury(dt);
    // equazioni sopra la testa (quelle degli altri fuori schermo le blocca sul bordo pinEquations)
    for (const [pid, text] of this.equations) {
      const p = this.playerOf(pid);
      if (!p) { text.setVisible(false); continue; }
      const { x, y } = VersusScene.eqPos(p, text);
      text.setVisible(true).setPosition(x, y);
    }

    for (const [cid, chest] of this.chests) {
      if (!chest.opening) continue;
      chest.t += dt;
      const frame = Math.floor(chest.t / CHEST_FRAME_TIME);
      if (frame <= 3) chest.sprite.setFrame(frame);
      if (chest.t >= CHEST_FRAME_TIME * 4 + 0.3) {
        chest.sprite.destroy();
        chest.text.destroy();
        this.chests.delete(cid);
      }
    }

    for (const pu of this.powerups.values()) {
      pu.t += dt;
      const [x, y, z] = this.powerupPose(pu);
      const blinking = pu.t >= pu.life - BLINK_TIME;
      pu.obj.setPosition(Math.round(x), Math.round(y - z)).setDepth(y)
        .setVisible(!blinking || Math.floor((pu.t - pu.life + BLINK_TIME) / 0.3) % 2 === 0);
      pu.shadow.setPosition(Math.round(x), Math.round(y + 7)).setScale(Math.max(0.5, 1 - z / 30));
    }

    // buff attivi in basso a sinistra: icona e secondi rimanenti
    for (const kind of Object.keys(this.buffs)) this.buffs[kind] = Math.max(0, this.buffs[kind] - dt);
    const key = Object.entries(this.buffs).map(([k, s]) => `${k}:${Math.ceil(s)}`).join(",");
    if (key !== this.buffKey) {
      this.buffKey = key;
      this.buffIcons.forEach((o) => o.destroy());
      this.buffIcons = [];
      Object.entries(this.buffs).forEach(([kind, secs], i) => {
        const x = 12 + i * 36;
        const y = H - 34;
        this.buffIcons.push(this.add.image(x, y, "upgrade_icons", POWERUP_ICON[kind] ?? 0).setOrigin(0, 0.5)
          .setScrollFactor(0).setDepth(DEPTH.hud));
        this.buffIcons.push(shadowText(this, x + 18, y, "gold10", `${Math.ceil(secs)}`).setOrigin(0, 0.5)
          .setScrollFactor(0).setDepth(DEPTH.hud));
      });
    }
  }
}
