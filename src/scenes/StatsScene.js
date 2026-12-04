import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H } from "../config/settings.js";
import { WORLDS } from "../config/worlds.js";
import { SKINS } from "../config/skins.js";
import { t } from "../core/i18n.js";
import { formatDuration } from "../core/utils.js";
import { computeAccuracy, computeGrade } from "../core/grade.js";
import { completeWorld, addSurvivorResult, addParametricResult, addOneMinuteResult, getProfile } from "../core/profile.js";
import { sendScore, getPosition, MODE, LOCAL_TEST } from "../net/leaderboard.js";
import { MenuButton } from "../ui/menuBackground.js";
import Floaters from "../ui/floaters.js";

const WORLD_LABELS = {
  Q: "menu.btn.world_q", ZX: "menu.btn.world_zx", QX: "menu.btn.world_qx", EQ: "menu.btn.world_eq",
  EXTRA: "stats.extra_modes",
};

// tempi della comparsa (s dall'apertura della schermata): con calma, si devono poter leggere
const TITLE_IN = 0.8;      // il titolo cade dall'alto e rimbalza
const ROW_START = 1.4;     // prima statistica
const ROW_GAP = 1.1;       // tra una statistica e la successiva
const ROW_IN = 0.5;        // scivola dentro da destra
const COUNT_TIME = 0.9;    // il numero conta da 0 al valore
const STAMP_DELAY = 0.6;   // pausa prima del timbro del voto
const STAMP_IN = 0.25;     // il timbro cala sul foglio (veloce: e' un colpo)
const AFTER = 0.8;         // pausa prima di record / sblocco e poi dei bottoni

const TITLE_Y = 46;
const ROW_Y0 = 108;
const CONFETTI = [0xffd700, 0x6464c8, 0xdc3232, 0x5cd65c, 0xff66cc, 0xffffff];
const MEDALS = [0xffd700, 0xd2d2e6, 0xcd7f32];

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const { Cubic, Back, Bounce, Quadratic } = Phaser.Math.Easing;

/** colore del voto: rosso sotto il 6, oro fino al 7.5, verde dall'8 */
const gradeColor = (g) => (g < 6 ? 0xff5a5a : g < 8 ? 0xffd700 : 0x6cf07a);

/** Riepilogo a fine partita (stats_state.py), che si scopre un pezzo alla volta:
 *  titolo che rimbalza e coriandoli, poi una statistica dopo l'altra (il numero conta
 *  fino al valore), il timbro del voto, record o mondo sbloccato, la posizione nella
 *  classifica online. Un click durante la comparsa la salta.
 *  Campagna: { run }  -> sblocca il mondo successivo, precisione e voto, classifica del mondo.
 *  Survivor: { mode: "survivor", score, runTime, level, kills } -> record e classifica.
 *  Parametrico: { mode: "parametric", score, runTime } -> record e classifica.
 *  1 Minuto: { mode: "oneminute", kills } -> record e classifica.
 *  Versus online: { mode: "versus", rank: [{ name, deaths }] } (classifica per morti);
 *  in arena ogni riga ha anche kills (classifica per kill, decisa dal server).
 *  Coop online: { mode: "coop", teamKills, wipes }. */
export default class StatsScene extends Phaser.Scene {
  constructor() {
    super("Stats");
  }

  init(data) {
    this.data_ = data;
  }

  create() {
    this.cameras.main.setBackgroundColor("#1e1e32");
    this.cameras.main.fadeIn(400);
    this.input.setDefaultCursor("default");
    this.isTouch = this.registry.get("inputMode") === "touch";
    this.blip = this.sound.add("blip_sfx", { volume: 0.25 });
    this.tick = this.sound.add("text_sfx", { volume: 0.12 });
    this.coinSfx = this.sound.add("coin_sfx", { volume: 0.3 });
    this.animT = 0;
    this.tickCooldown = 0;
    this.skipped = false;
    this.leaving = false;
    this.position = undefined; // posizione in classifica: undefined = in attesa, null = nessuna

    this.floaters = new Floaters(this);
    const r = this.buildResult(this.data_);
    this.result = r;

    // --- titolo e sottotitolo ---
    this.title = this.shadowed(W / 2, -40, "gold32", r.title, 0xffffff, 2);
    this.subtitle = r.subtitle
      ? this.shadowed(W / 2, TITLE_Y + 30, "gold12", r.subtitle, 0xaaaaaa).setAlpha(0)
      : null;

    // --- statistiche: a sinistra se accanto c'e' il timbro del voto ---
    const step = r.rows.length > 5 ? 18 : 24;
    const rowX = r.grade != null ? W / 2 - 55 : W / 2;
    this.rows = r.rows.map((row, i) => ({
      ...row,
      start: ROW_START + i * ROW_GAP,
      x: rowX,
      obj: this.shadowed(rowX, ROW_Y0 + i * step, "gold16", row.render(row.value == null ? null : 0), row.tint ?? 0xffff64)
        .setAlpha(0),
      shown: -1,     // ultimo numero mostrato
      started: false,
      popped: false,
    }));
    let tNext = ROW_START + Math.max(0, r.rows.length - 1) * ROW_GAP + Math.max(ROW_IN, COUNT_TIME);
    const rowsBottom = ROW_Y0 + (r.rows.length - 1) * step;

    // --- timbro del voto (campagna) ---
    this.stamp = null;
    if (r.grade != null) {
      const color = gradeColor(r.grade);
      const ring = this.add.graphics();
      ring.lineStyle(3, color, 1).strokeCircle(0, 0, 34).lineStyle(1, color, 0.6).strokeCircle(0, 0, 29);
      const label = this.add.bitmapText(0, -19, "gold10", t("stats.grade", { v: "" }).replace(/[\s:]+$/, ""))
        .setOrigin(0.5).setTint(color);
      const value = this.add.bitmapText(0, 5, "gold32", String(r.grade)).setOrigin(0.5).setTint(color);
      const valueShadow = this.add.bitmapText(2, 7, "gold32", String(r.grade)).setOrigin(0.5).setTint(0x000000).setAlpha(0.5);
      this.stamp = {
        start: tNext + STAMP_DELAY,
        landed: false,
        obj: this.add.container(W / 2 + 135, ROW_Y0 + 32, [ring, label, valueShadow, value]).setAlpha(0).setAngle(-10),
      };
      tNext = this.stamp.start + STAMP_IN;
    }

    // --- pannello scuro dietro le statistiche: si apre mentre atterra il titolo ---
    const panelBottom = Math.max(rowsBottom, this.stamp ? ROW_Y0 + 70 : 0) + 18;
    const panelTop = ROW_Y0 - 20;
    const panelW = this.stamp ? 390 : 340;
    const panelH = panelBottom - panelTop;
    const panel = this.add.graphics()
      .fillStyle(0x000000, 0.28).fillRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 8)
      .lineStyle(1, 0xd2d2e6, 0.25).strokeRoundedRect(-panelW / 2 + 0.5, -panelH / 2 + 0.5, panelW - 1, panelH - 1, 8);
    this.panel = this.add.container(W / 2, panelTop + panelH / 2, [panel]).setDepth(-0.5).setAlpha(0);

    // --- record nuovo / mondo sbloccato ---
    this.badges = [];
    let badgeY = panelBottom + 16;
    const addBadge = (text, color) => {
      this.badges.push({
        start: tNext + AFTER,
        done: false,
        y: badgeY,
        obj: this.shadowed(W / 2, badgeY, "gold16", text, color).setScale(0),
      });
      tNext += AFTER;
      badgeY += 22;
    };
    if (r.newRecord) addBadge(t("web.new_record"), 0xffd700);
    if (r.unlocked && WORLD_LABELS[r.unlocked]) {
      addBadge(t("stats.unlocked", { name: t(WORLD_LABELS[r.unlocked]) }), 0xffc800);
    }

    // --- classifica online: posizione appena risponde Firestore ---
    this.positionY = badgeY + (this.badges.length ? 2 : 0);
    this.positionText = this.shadowed(W / 2, this.positionY, "gold12", "", 0xb4c8ff).setAlpha(0);
    this.localNote = LOCAL_TEST && r.ranking
      ? this.add.bitmapText(W / 2, this.positionY + 15, "gold10", t("web.rank_local")).setOrigin(0.5).setTint(0x8080a0).setAlpha(0)
      : null;
    if (r.ranking) this.loadPosition(r.ranking);

    // --- bottoni: menu, e classifica della modalita' se c'e' ---
    this.revealEnd = tNext + AFTER;
    const by = H - 46;
    this.buttons = [];
    if (r.ranking) {
      this.buttons.push(new MenuButton(this, W / 2 - 115, by, 110, 30, t("menu.btn.leaderboards"), {
        onClick: () => this.leave("Rank", { mode: r.ranking.mode }),
      }));
      this.buttons.push(new MenuButton(this, W / 2 + 5, by, 110, 30, "menu", { onClick: () => this.leave("Menu") }));
    } else {
      this.buttons.push(new MenuButton(this, W / 2 - 55, by, 110, 30, "menu", { onClick: () => this.leave("Menu") }));
    }
    this.buttonsOn = false;
    this.setButtonsAlpha(0);

    // --- coriandoli: due "sparacoriandoli" dagli angoli in basso quando atterra il titolo ---
    const popper = (angle) => this.add.particles(0, 0, "px", {
      angle, speed: { min: 170, max: 320 }, gravityY: 260, lifespan: { min: 1400, max: 2200 },
      scale: { min: 1, max: 2 }, rotate: { min: 0, max: 360 }, alpha: { start: 1, end: 0.2 },
      tint: CONFETTI, emitting: false,
    }).setDepth(5);
    this.poppers = [popper({ min: -80, max: -50 }), popper({ min: -130, max: -100 })];
    this.sparkle = this.add.particles(0, 0, "px", {
      speed: { min: 40, max: 140 }, lifespan: { min: 400, max: 800 }, scale: { start: 1.5, end: 0 },
      tint: CONFETTI, emitting: false,
    }).setDepth(5);
    this.titleLanded = false;

    // --- il personaggio del giocatore, accanto ai bottoni: fa un salto a ogni statistica ---
    this.skin = SKINS[getProfile().skin] || SKINS[0];
    const [texture] = this.skin.anims.idle_down;
    this.heroX = W / 2 - 160;
    this.heroGround = H - 18;                      // piedi
    this.heroShadowEl = this.add.ellipse(this.heroX, this.heroGround, 22, 7, 0x000000, 0.3);
    this.heroSkinShadow = this.skin.shadow ? this.add.image(this.heroX, 0, "shadow").setOrigin(0.5, 0) : null;
    this.hero = this.add.sprite(this.heroX, 0, texture, 0).setOrigin(0.5, 0);
    this.heroFrame = 0;
    this.heroFrameT = 0;
    this.hopT = null;                              // s dall'inizio del salto, null = a terra

    // --- input: click / tocco / tasto salta la comparsa; poi R o Invio tornano al menu ---
    this.input.on("pointerdown", (p) => {
      this.isTouch = p.wasTouch;
      if (this.leaving) return;
      if (!this.buttonsOn) { this.skip(); return; }
      const b = this.buttons.find((x) => x.contains(p.x, p.y));
      if (b) b.onClick();
    });
    const kb = this.input.keyboard;
    kb.on("keydown", (e) => {
      this.isTouch = false;
      if (this.leaving) return;
      if (!this.buttonsOn) { this.skip(); return; }
      if (e.key === "r" || e.key === "R" || e.key === "Enter" || e.key === "Escape") this.leave("Menu");
    });
  }

  /** testo bitmap con ombra, in un container (si sposta e scala tutto insieme) */
  shadowed(x, y, font, text, tint, off = 1) {
    const shadow = this.add.bitmapText(off, off, font, text).setOrigin(0.5).setTint(0x191919);
    const main = this.add.bitmapText(0, 0, font, text).setOrigin(0.5).setTint(tint);
    const c = this.add.container(x, y, [shadow, main]);
    c.setText = (s) => { shadow.setText(s); main.setText(s); return c; };
    return c;
  }

  /** testi, statistiche, record e classifica di ogni modalita'. Salva i record e invia il
   *  punteggio (una volta sola per partita, senza aspettare la risposta) */
  buildResult(d) {
    const num = (key) => (v) => t(key, { v: v ?? "" });
    const r = { title: "", subtitle: "", rows: [], grade: null, newRecord: false, unlocked: null, ranking: null };

    if (d.mode === "survivor") {
      r.newRecord = addSurvivorResult(d.score, d.level);
      r.title = t("stats.survivor_complete");
      r.rows = [
        { render: num("stats.coins"), value: d.score },
        { render: num("stats.level_reached"), value: d.level },
        { render: (v) => t("stats.time", { v: formatDuration(v ?? 0) }), value: Math.floor(d.runTime) },
      ];
      r.ranking = { mode: MODE.SURVIVOR, field: "level", value: d.level };
      this.submit(MODE.SURVIVOR, { level: d.level, seconds: Math.floor(d.runTime), kills: d.kills ?? 0 });
    } else if (d.mode === "versus") {
      const me = getProfile().name;
      r.title = t("stats.arena_over");
      r.rows = (d.rank || []).map((p, i) => ({
        // arena: kill e morti; versus: solo le morti, come il desktop
        render: () => (p.kills !== null && p.kills !== undefined
          ? `${i + 1}. ${p.name} - K ${p.kills}  D ${p.deaths}`
          : `${i + 1}. ${p.name} - ${p.deaths}`),
        value: null,
        tint: MEDALS[i] ?? (p.name === me ? 0xffff64 : 0xffffff),
      }));
    } else if (d.mode === "coop") {
      r.title = t("stats.coop_over");
      r.rows = [
        { render: num("stats.team_kills"), value: d.teamKills ?? 0 },
        { render: num("stats.team_wipes"), value: d.wipes ?? 0 },
      ];
    } else if (d.mode === "parametric") {
      r.newRecord = addParametricResult(d.score);
      r.title = t("stats.game_over");
      r.subtitle = t("menu.btn.literal");
      r.rows = [
        { render: num("stats.score"), value: d.score },
        { render: (v) => t("stats.time", { v: formatDuration(v ?? 0) }), value: Math.floor(d.runTime) },
      ];
      r.ranking = { mode: MODE.PARAMETRIC, field: "coins", value: d.score };
      this.submit(MODE.PARAMETRIC, { coins: d.score, seconds: Math.floor(d.runTime) });
    } else if (d.mode === "systems") {
      r.title = d.solved >= d.total ? t("stats.level_complete") : t("stats.game_over");
      r.subtitle = t("menu.btn.systems");
      r.rows = [
        { render: (v) => t("stats.systems", { v: `${v ?? 0} / ${d.total}` }), value: d.solved },
        { render: (v) => t("stats.time", { v: formatDuration(v ?? 0) }), value: Math.floor(d.runTime) },
      ];
    } else if (d.mode === "oneminute") {
      r.newRecord = addOneMinuteResult(d.kills);
      r.title = t("stats.level_complete");
      r.subtitle = t("menu.btn.one_minute");
      r.rows = [
        { render: num("stats.equations"), value: d.kills },
        { render: num("web.best"), value: getProfile().records.oneMinute, tint: 0xb4c8ff },
      ];
      r.ranking = { mode: MODE.ONE_MINUTE, field: "kills", value: d.kills };
      this.submit(MODE.ONE_MINUTE, { kills: d.kills });
    } else {
      const run = d.run;
      const world = WORLDS[run.world];
      const accuracy = computeAccuracy(run);
      const seconds = Math.floor(run.runTime);
      r.unlocked = completeWorld(world.unlocks, run.score);
      r.title = t("stats.level_complete");
      r.subtitle = t(world.titleKey);
      r.rows = [
        { render: (v) => t("stats.time", { v: formatDuration(v ?? 0) }), value: seconds },
        { render: (v) => t("stats.coins", { v: `${v ?? 0} / ${run.coinsSpawned}` }), value: run.score },
        { render: num("stats.accuracy"), value: accuracy },
      ];
      r.grade = computeGrade(run);
      r.ranking = { mode: MODE[run.world], field: "seconds", value: seconds, dir: "ASCENDING" };
      this.submit(MODE[run.world], { seconds, coins: run.score, accuracy, grade: r.grade });
    }
    return r;
  }

  /** punteggio alla classifica online, una volta sola per partita */
  submit(mode, stats) {
    if (this.data_.submitted) { this.sent = Promise.resolve(false); return; }
    this.data_.submitted = true;
    this.sent = sendScore(getProfile().name, mode, stats);
  }

  /** dopo l'invio (cosi' la classifica letta e' gia' aggiornata) chiede la posizione */
  async loadPosition({ mode, field, value, dir }) {
    await this.sent;
    const pos = await getPosition(mode, field, value, dir);
    if (!this.sys.isActive()) return;
    this.position = pos;
    if (pos) this.positionText.setText(t("web.rank_position", { v: pos }));
  }

  /** click durante la comparsa: tutto subito, senza la raffica di suoni */
  skip() {
    if (this.skipped || this.animT >= this.revealEnd) return;
    this.skipped = true;
    this.animT = this.revealEnd;
    this.blip.play();
  }

  setButtonsAlpha(a) {
    for (const b of this.buttons) [b.shadow, b.face, b.textShadow, b.text].forEach((o) => o.setAlpha(a));
  }

  leave(scene, data) {
    if (this.leaving) return;
    this.leaving = true;
    this.blip.play();
    this.cameras.main.fadeOut(400);
    this.cameras.main.once("camerafadeoutcomplete", () => this.scene.start(scene, data));
  }

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.animT += dt;
    this.tickCooldown -= dt;
    const T = this.animT;
    const loud = !this.skipped; // saltando la comparsa niente suoni ed effetti a raffica
    this.floaters.update(dt);

    // titolo: cade e rimbalza, poi ondeggia piano
    const kt = clamp01(T / TITLE_IN);
    const bob = kt >= 1 ? Math.sin((T - TITLE_IN) * 2.2) * 2 : 0;
    this.title.setY(Math.round(-40 + (TITLE_Y + 40) * Bounce.Out(kt) + bob));
    if (!this.titleLanded && kt >= 1) {
      this.titleLanded = true;
      if (loud) {
        this.poppers[0].explode(45, 30, H + 4);
        this.poppers[1].explode(45, W - 30, H + 4);
        this.coinSfx.play();
      }
    }
    this.subtitle?.setAlpha(clamp01((T - TITLE_IN * 0.6) / 0.3));

    // pannello: si apre in verticale prima della prima statistica
    const kp = clamp01((T - TITLE_IN * 0.5) / (ROW_START - TITLE_IN * 0.5));
    this.panel.setAlpha(kp).setScale(1, 0.6 + 0.4 * Cubic.Out(kp));

    // statistiche
    for (const row of this.rows) {
      const k = clamp01((T - row.start) / ROW_IN);
      if (k <= 0) continue;
      if (!row.started) { row.started = true; if (loud) this.blip.play(); }
      row.obj.setAlpha(k).setX(Math.round(row.x + (1 - Cubic.Out(k)) * 40));
      if (row.value == null) continue;
      const kc = clamp01((T - row.start) / COUNT_TIME);
      const v = Math.round(row.value * Quadratic.Out(kc));
      if (v !== row.shown) {
        row.shown = v;
        row.obj.setText(row.render(v));
        if (loud && kc < 1 && this.tickCooldown <= 0) { this.tick.play(); this.tickCooldown = 0.05; }
      }
      // piccolo "pop" quando il numero arriva
      if (kc >= 1 && !row.popped) {
        row.popped = true;
        if (loud) {
          this.tweens.add({ targets: row.obj, scale: { from: 1.15, to: 1 }, duration: 160, ease: "Quad.Out" });
          this.hop();
        }
      }
    }

    // timbro del voto: cala dall'alto (grande -> normale), scossa e scintille
    if (this.stamp) {
      const s = this.stamp;
      const k = clamp01((T - s.start) / STAMP_IN);
      s.obj.setAlpha(k).setScale(3 - 2 * Quadratic.In(k));
      if (k >= 1 && !s.landed) {
        s.landed = true;
        if (loud) {
          this.cameras.main.shake(140, 0.008);
          this.sparkle.explode(30, s.obj.x, s.obj.y);
          this.coinSfx.play();
          this.hop();
        }
      }
    }

    // record e sblocco: crescono con un rimbalzo, poi pulsano piano
    for (const b of this.badges) {
      const k = clamp01((T - b.start) / 0.4);
      if (k <= 0) continue;
      if (!b.done) {
        b.done = true;
        if (loud) {
          this.sparkle.explode(24, W / 2, b.y);
          this.coinSfx.play();
          this.hop();
        }
      }
      const pulse = k >= 1 ? 1 + 0.05 * Math.sin((T - b.start) * 5) : Back.Out(k);
      b.obj.setScale(pulse);
    }

    // posizione in classifica (quando risponde Firestore) e bottoni a fine comparsa
    if (T >= this.revealEnd) {
      if (this.position) this.positionText.setAlpha(Math.min(1, this.positionText.alpha + dt * 4));
      this.localNote?.setAlpha(Math.min(1, this.localNote.alpha + dt * 4));
      const a = clamp01((T - this.revealEnd) / 0.3);
      this.setButtonsAlpha(a);
      this.buttonsOn = true;
    }
    if (this.buttonsOn) for (const b of this.buttons) b.update(dt, this.input.activePointer, this.isTouch);
    this.updateHero(dt);
  }

  /** salto di gioia del personaggio (se e' gia' in aria riparte da terra) */
  hop() {
    this.hopT = 0;
  }

  updateHero(dt) {
    const skin = this.skin;
    this.heroFrameT += dt;
    if (this.heroFrameT >= skin.frameTime) { this.heroFrameT = 0; this.heroFrame++; }
    const [, row, flip, count] = skin.anims.idle_down;
    this.hero.setFrame(row * skin.cols + (this.heroFrame % count)).setFlipX(flip);

    const HOP_TIME = 0.36;
    let lift = 0;
    if (this.hopT !== null) {
      this.hopT += dt;
      if (this.hopT >= HOP_TIME) this.hopT = null;
      else lift = 14 * Math.sin((Math.PI * this.hopT) / HOP_TIME);
    }
    const top = Math.round(this.heroGround - 43 - lift); // piedi a 43 px dal bordo alto del frame
    this.hero.setY(top);
    this.heroSkinShadow?.setY(top);
    const k = 1 - lift / 30; // l'ombra a terra si stringe mentre salta
    this.heroShadowEl.setSize(22 * k, 7 * k).setAlpha(0.3 * k);
  }
}
