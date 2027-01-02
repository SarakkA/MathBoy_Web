import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H } from "../config/settings.js";
import { WORLDS } from "../config/worlds.js";
import { SURVIVOR } from "../config/survivor.js";
import { SKINS } from "../config/skins.js";
import { mySkin } from "../core/outfit.js";
import { t } from "../core/i18n.js";
import { formatDuration } from "../core/utils.js";
import { computeAccuracy, computeGrade } from "../core/grade.js";
import { completeWorld, addSurvivorResult, addParametricResult, addOneMinuteResult, getProfile } from "../core/profile.js";
import { RANKING, hasFeedback, openFeedback } from "../config/edition.js";
import { sendScore, getPosition, MODE } from "../net/leaderboard.js";
import { newRun } from "../core/run.js";
import { changeScene } from "../ui/transitions.js";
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

// multiplayer: riquadro con una riga (una colonna per giocatore) e i personaggi sotto
const MP_PANEL_TOP = 84;
const MP_PANEL_BOTTOM = 136;
const MP_LABEL_Y = 100;    // "UCCISIONI   MORTI"
const MP_NUM_Y = 118;      // i numeri, sotto le etichette
const MP_STAT_DX = 28;     // distanza delle due statistiche dal centro della colonna
const MP_FEET = 250;       // piedi dei personaggi
const MP_SCALE = 2;        // personaggi ingranditi: sono i protagonisti della schermata
const MP_HEAD = 66;        // dai piedi a sopra la testa (gia' in scala): li' va il "VINCE!"
const MP_NAME_MAX = 12;    // caratteri del nome sotto il personaggio
const WIN_IN = 0.4;        // comparsa del "VINCE!" e scurimento degli altri
const WIN_HOP_EVERY = 0.9; // il vincitore saltella di continuo
const HOP_TIME = 0.36;

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** hash FNV-1a a 32 bit in esadecimale: nomi qualsiasi (lettere accentate, ecc.) dentro
 *  un ID di documento Firestore corto e pulito */
function hashText(s) {
  let h = 0x811c9dc5;
  for (const ch of s) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
const { Cubic, Back, Bounce, Quadratic } = Phaser.Math.Easing;

/** colore del voto: rosso sotto il 6, oro fino al 7.5, verde dall'8 */
const gradeColor = (g) => (g < 6 ? 0xff5a5a : g < 8 ? 0xffd700 : 0x6cf07a);

/** Riepilogo a fine partita (stats_state.py), che si scopre un pezzo alla volta:
 *  titolo che rimbalza e coriandoli, poi una statistica dopo l'altra (il numero conta
 *  fino al valore), il timbro del voto, record o mondo sbloccato, il bottone per inviare il
 *  punteggio alla classifica online (chi non vuole comparire non lo preme). Un click durante la comparsa la salta.
 *  Campagna: { run }  -> sblocca il mondo successivo, precisione e voto, classifica del mondo.
 *  Survivor: { mode: "survivor", score, runTime, level, kills } -> record e classifica.
 *  Parametrico: { mode: "parametric", score, runTime } -> record e classifica.
 *  Specchio e Fisica: { mode: "mirror" | "physics", won, seconds, phase, phases, solved }
 *  -> vittoria e classifica per tempo, oppure sconfitta e "Riprova".
 *  1 Minuto: { mode: "oneminute", kills } -> record e classifica.
 *  Versus online: { mode: "versus", arena, rank, players: [{ pid, name, skin, kills, deaths, isMe }] }
 *  (players nell'ordine della classifica del server). Coop online: { mode: "coop", teamKills,
 *  wipes, revives, players }. Con players la schermata mostra una riga per giocatore nel riquadro e
 *  sotto i personaggi col nome; il vincitore (in coop tutti) e' evidenziato coi coriandoli. */
export default class StatsScene extends Phaser.Scene {
  constructor() {
    super("Stats");
  }

  init(data) {
    this.data_ = data;
  }

  create() {
    this.cameras.main.setBackgroundColor("#1e1e32");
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
    this.pendingScore = null;  // invio pronto, parte solo col bottone (submit)
    this.sending = false;

    this.floaters = new Floaters(this);
    const r = this.buildResult(this.data_);
    // classifica spenta: niente posizione, avvisi e bottoni
    if (!RANKING) { r.ranking = null; r.rankNote = null; }
    this.result = r;

    // --- titolo e sottotitolo ---
    this.title = this.shadowed(W / 2, -40, "gold32", r.title, r.titleTint ?? 0xffffff, 2);
    this.subtitle = r.subtitle
      ? this.shadowed(W / 2, TITLE_Y + 30, "gold12", r.subtitle, 0xaaaaaa).setAlpha(0)
      : null;

    // --- statistiche: a sinistra se accanto c'e' il timbro del voto ---
    // (row.x / row.y / row.font / row.group: righe messe a mano, come le colonne del
    // multiplayer; le righe dello stesso gruppo compaiono insieme)
    const step = r.rows.length > 5 ? 18 : 24;
    const rowX = r.grade != null ? W / 2 - 55 : W / 2;
    this.rows = r.rows.map((row, i) => {
      const x = row.x ?? rowX;
      const y = row.y ?? ROW_Y0 + i * step;
      return {
        ...row,
        start: ROW_START + (row.group ?? i) * ROW_GAP,
        x,
        obj: this.shadowed(x, y, row.font ?? "gold16", row.render(row.value == null ? null : 0), row.tint ?? 0xffff64)
          .setAlpha(0),
        shown: -1,     // ultimo numero mostrato
        started: false,
        popped: false,
      };
    });
    const groups = r.rows.reduce((m, row, i) => Math.max(m, (row.group ?? i) + 1), 0);
    let tNext = ROW_START + Math.max(0, groups - 1) * ROW_GAP + Math.max(ROW_IN, COUNT_TIME);
    const rowsBottom = ROW_Y0 + (r.rows.length - 1) * step;

    // --- multiplayer: etichette delle colonne, personaggi e vincitore ---
    this.fighters = [];
    this.win = null;
    if (r.players) tNext = this.createFighters(r, tNext);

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
    const panelBottom = r.players ? MP_PANEL_BOTTOM : Math.max(rowsBottom, this.stamp ? ROW_Y0 + 70 : 0) + 18;
    const panelTop = r.players ? MP_PANEL_TOP : ROW_Y0 - 20;
    const panelW = r.panelW ?? (this.stamp ? 390 : 340);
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

    // --- classifica online: posizione dopo l'invio, appena risponde Firestore ---
    this.positionY = badgeY + (this.badges.length ? 2 : 0);
    this.positionText = this.shadowed(W / 2, this.positionY, "gold12", "", 0xb4c8ff).setAlpha(0);
    // partita non inviata (troppo corta): l'avviso prende il posto della posizione
    // (e sotto, dopo il bottone, com'e' andato l'invio)
    this.rankNote = this.add.bitmapText(W / 2, this.positionY, "gold10", r.rankNote ?? "")
      .setOrigin(0.5).setTint(0x8080a0).setAlpha(0);

    // --- bottoni: menu, e classifica della modalita' se c'e' ---
    this.revealEnd = tNext + AFTER;
    const by = H - 46;
    this.buttons = [];
    if (r.ranking) {
      this.buttons.push(new MenuButton(this, W / 2 - 115, by, 110, 30, t("menu.btn.leaderboards"), {
        onClick: () => this.leave("Rank", { mode: r.ranking.mode }),
      }));
      this.buttons.push(new MenuButton(this, W / 2 + 5, by, 110, 30, "menu", { onClick: () => this.leave("Menu") }));
    } else if (r.retry) {
      this.buttons.push(new MenuButton(this, W / 2 - 115, by, 110, 30, t("web.mirror_retry"), {
        onClick: () => this.leave(r.retry, r.retryData?.()),
      }));
      this.buttons.push(new MenuButton(this, W / 2 + 5, by, 110, 30, "menu", { onClick: () => this.leave("Menu") }));
    } else {
      this.buttons.push(new MenuButton(this, W / 2 - 55, by, 110, 30, "menu", { onClick: () => this.leave("Menu") }));
    }
    // il punteggio non parte da solo: al posto della posizione c'e' il bottone per inviarlo
    this.submitBtn = null;
    if (r.ranking && this.pendingScore) {
      this.submitBtn = new MenuButton(this, W / 2 - 75, this.positionY - 9, 150, 24, t("web.rank_submit"), {
        onClick: () => this.sendPending(),
      });
      this.buttons.push(this.submitBtn);
    }
    if (hasFeedback()) {
      this.buttons.push(new MenuButton(this, W - 96, by, 86, 30, t("web.feedback"), { onClick: () => openFeedback(this) }));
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
    if (r.grand) this.createGrand();

    // --- il personaggio del giocatore, accanto ai bottoni: fa un salto a ogni statistica ---
    // (nel multiplayer no: ci sono gia' i personaggi di tutti sopra)
    this.hero = null;
    this.hopT = null;                              // s dall'inizio del salto, null = a terra
    if (!r.players) {
      this.skin = mySkin(this);
      const [texture] = this.skin.anims.idle_down;
      this.heroX = W / 2 - 160;
      this.heroGround = H - 18;                      // piedi
      this.heroShadowEl = this.add.ellipse(this.heroX, this.heroGround, 22, 7, 0x000000, 0.3);
      this.heroSkinShadow = this.skin.shadow ? this.add.image(this.heroX, 0, "shadow").setOrigin(0.5, 0) : null;
      this.hero = this.add.sprite(this.heroX, 0, texture, 0).setOrigin(0.5, 0);
      this.heroFrame = 0;
      this.heroFrameT = 0;
    }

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
      if (this.result.retry && (e.key === "r" || e.key === "R")) this.leave(this.result.retry, this.result.retryData?.());
      else if (e.key === "r" || e.key === "R" || e.key === "Enter" || e.key === "Escape") this.leave("Menu");
    });
  }

  /** fine della storia: pioggia di coriandoli su tutto lo schermo, fuochi d'artificio a
   *  pixel, lampo dorato all'atterraggio del titolo e il suggerimento sopra i bottoni */
  createGrand() {
    this.rain = this.add.particles(0, 0, "px", {
      x: { min: 0, max: W }, y: -6, speedY: { min: 40, max: 90 }, speedX: { min: -20, max: 20 },
      gravityY: 15, lifespan: 6000, scale: { min: 1, max: 2 }, rotate: { min: 0, max: 360 },
      tint: CONFETTI, frequency: 35, emitting: false,
    }).setDepth(-0.2);
    this.fireworks = this.add.particles(0, 0, "px", {
      speed: { min: 50, max: 150 }, gravityY: 90, lifespan: { min: 700, max: 1200 },
      scale: { start: 2, end: 0 }, alpha: { start: 1, end: 0.3 }, emitting: false,
    }).setDepth(-0.3);
    // sopra i bottoni e sopra la testa del personaggio in basso a sinistra
    this.hintText = this.add.bitmapText(W / 2, H - 76, "gold10", this.result.hint)
      .setOrigin(0.5).setTint(0xffe680).setAlpha(0);
  }

  /** un fuoco d'artificio: scoppio di un colore solo in un punto a caso della meta' alta */
  firework() {
    const x = Phaser.Math.Between(60, W - 60);
    const y = Phaser.Math.Between(30, 150);
    this.fireworks.setParticleTint(Phaser.Utils.Array.GetRandom(CONFETTI));
    this.fireworks.explode(36, x, y);
  }

  /** atterraggio del titolo: ondate di coriandoli, pioggia e fuochi continui (niente lampo
   *  a tutto schermo: bastano i coriandoli) */
  startGrand(loud) {
    if (loud) this.cameras.main.shake(250, 0.01);
    for (const delay of [350, 700]) {
      this.time.delayedCall(delay, () => {
        this.poppers[0].explode(45, 30, H + 4);
        this.poppers[1].explode(45, W - 30, H + 4);
      });
    }
    this.rain.start();
    this.firework();
    this.time.addEvent({ delay: 650, loop: true, callback: () => this.firework() });
  }

  /** testo bitmap con ombra, in un container (si sposta e scala tutto insieme) */
  shadowed(x, y, font, text, tint, off = 1) {
    const shadow = this.add.bitmapText(off, off, font, text).setOrigin(0.5).setTint(0x191919);
    const main = this.add.bitmapText(0, 0, font, text).setOrigin(0.5).setTint(tint);
    const c = this.add.container(x, y, [shadow, main]);
    c.setText = (s) => { shadow.setText(s); main.setText(s); return c; };
    return c;
  }

  /** testi, statistiche, record e classifica di ogni modalita'. Salva i record in locale e
   *  prepara il punteggio: alla classifica lo manda solo il giocatore, col bottone */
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
      // in classifica solo le partite di almeno SURVIVOR.minRankedSeconds
      if (d.runTime >= SURVIVOR.minRankedSeconds) {
        this.submit(MODE.SURVIVOR, { level: d.level, seconds: Math.floor(d.runTime), kills: d.kills ?? 0 }, r.ranking);
      } else {
        r.rankNote = t("web.rank_too_short", { v: formatDuration(SURVIVOR.minRankedSeconds) });
      }
    } else if ((d.mode === "versus" || d.mode === "coop") && d.players?.length) {
      this.buildMultiplayer(d, r);
    } else if (d.mode === "versus") {
      const me = getProfile().name;
      r.title = t("stats.arena_over");
      r.rows = (d.rank || []).map((p, i) => ({
        // arena: solo le equazioni risolte (kill); versus: solo le morti, come il desktop
        render: () => (p.kills !== null && p.kills !== undefined
          ? `${i + 1}. ${p.name} - ${t("web.solved_col")} ${p.kills}`
          : `${i + 1}. ${p.name} - ${p.deaths}`),
        value: null,
        tint: MEDALS[i] ?? (p.name === me ? 0xffff64 : 0xffffff),
      }));
    } else if (d.mode === "coop") {
      r.title = t("stats.coop_over");
      r.rows = [
        { render: num("stats.team_kills"), value: d.teamKills ?? 0 },
        { render: num("stats.team_wipes"), value: d.wipes ?? 0 },
        { render: (v) => `${t("web.revives_col")}: ${v ?? 0}`, value: d.revives ?? 0 },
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
      this.submit(MODE.PARAMETRIC, { coins: d.score, seconds: Math.floor(d.runTime) }, r.ranking);
    } else if (d.mode === "systems") {
      const done = d.solved >= d.total;
      const seconds = Math.floor(d.runTime);
      r.title = done ? t("stats.level_complete") : t("stats.game_over");
      r.subtitle = t("menu.btn.systems");
      r.rows = [
        { render: (v) => t("stats.systems", { v: `${v ?? 0} / ${d.total}` }), value: d.solved },
        { render: (v) => t("stats.time", { v: formatDuration(v ?? 0) }), value: seconds },
      ];
      // classifica per tempo: solo le partite finite (una persa a meta' sarebbe "piu' veloce")
      if (done) {
        r.ranking = { mode: MODE.SYSTEMS, field: "seconds", value: seconds, dir: "ASCENDING" };
        this.submit(MODE.SYSTEMS, { seconds }, r.ranking);
      }
    } else if (d.mode === "mirror" || d.mode === "physics") {
      // vittoria (coriandoli e classifica per tempo) o sconfitta (niente festa, riprova).
      // practice: Fisica cominciata da una manche avanti (?round=), non vale per la classifica
      const physics = d.mode === "physics";
      const mode = physics ? MODE.PHYSICS : MODE.MIRROR;
      const seconds = Math.floor(d.seconds ?? 0);
      r.subtitle = t(physics ? "web.physics" : "web.mirror");
      if (d.won) {
        r.title = t("web.mirror_win");
        r.titleTint = 0xffd700;
        r.rows = [
          { render: (v) => t("stats.time", { v: formatDuration(v ?? 0) }), value: seconds },
          { render: num("stats.equations"), value: d.solved },
        ];
        if (!d.practice) {
          r.ranking = { mode, field: "seconds", value: seconds, dir: "ASCENDING" };
          this.submit(mode, { seconds }, r.ranking);
        }
      } else {
        r.title = t("web.mirror_lose");
        r.titleTint = 0xff5a5a;
        r.noConfetti = true;
        r.rows = [
          { render: (v) => t(physics ? "web.physics_round_reached" : "web.mirror_phase_reached", { v: `${v ?? 0} / ${d.phases}` }), value: d.phase },
          { render: num("stats.equations"), value: d.solved },
        ];
        r.retry = physics ? "Physics" : "Mirror";
      }
    } else if (d.mode === "campaign_lost") {
      // storia, vite finite: sconfitta (niente festa, niente classifica), si riprova il mondo
      const run = d.run;
      r.title = t("web.mirror_lose");
      r.titleTint = 0xff5a5a;
      r.noConfetti = true;
      r.subtitle = t(WORLDS[run.world].titleKey);
      r.rows = [
        { render: (v) => t("web.room_reached", { v: `${v ?? 0} / ${d.rooms}` }), value: run.room + 1 },
        { render: (v) => t("stats.coins", { v: `${v ?? 0} / ${run.coinsSpawned}` }), value: run.score },
        { render: (v) => t("stats.time", { v: formatDuration(v ?? 0) }), value: Math.floor(run.runTime) },
      ];
      r.retry = "Level";
      r.retryData = () => ({ run: newRun(run.world, getProfile().skin) });
    } else if (d.mode === "oneminute") {
      r.newRecord = addOneMinuteResult(d.kills);
      r.title = t("stats.level_complete");
      r.subtitle = t("menu.btn.one_minute");
      r.rows = [
        { render: num("stats.equations"), value: d.kills },
        { render: num("web.best"), value: getProfile().records.oneMinute, tint: 0xb4c8ff },
      ];
      r.ranking = { mode: MODE.ONE_MINUTE, field: "kills", value: d.kills };
      this.submit(MODE.ONE_MINUTE, { kills: d.kills }, r.ranking);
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
      // fine della storia: festa piu' grande e il trucco per sbloccare tutto in un'altra partita
      if (!world.unlocks || world.unlocks === "EXTRA") {
        r.grand = true;
        r.title = t("web.story_complete");
        r.titleTint = 0xffd700;
        r.hint = t("web.unlock_hint");
      }
      r.grade = computeGrade(run);
      // per voto, a pari voto chi ha fatto prima (come RankScene)
      r.ranking = { mode: MODE[run.world], field: "grade", value: r.grade, then: ["seconds", "ASCENDING", seconds] };
      this.submit(MODE[run.world], { seconds, coins: run.score, accuracy, grade: r.grade }, r.ranking);
    }
    return r;
  }

  /** versus / arena / coop: chi ha vinto, titolo dal punto di vista di chi guarda, una
   *  colonna per giocatore (uccisioni e morti) o le statistiche di squadra in coop.
   *  Versus: vince chi muore meno, a pari morti e' pareggio. Arena: conta solo quante
   *  equazioni si sono risolte (le morti non si mostrano), a pari merito vincono tutti
   *  i primi e la posizione e' la stessa. Coop: tutti. */
  buildMultiplayer(d, r) {
    const coop = d.mode === "coop";
    const arena = !coop && (d.arena || d.players.length > 2);
    const players = d.players.map((p, i) => ({ ...p, rank: i + 1 }));
    if (arena) players.forEach((p) => { p.rank = 1 + players.filter((q) => q.kills > p.kills).length; });
    // versus: giocatore 1 a sinistra, giocatore 2 a destra (ordine della stanza)
    if (!coop && !arena) players.sort((a, b) => (a.pid ?? 99) - (b.pid ?? 99));

    if (coop) {
      players.forEach((p) => { p.winner = true; });
    } else if (arena) {
      const top = Math.max(...players.map((p) => p.kills));
      players.forEach((p) => { p.winner = p.kills === top; });
    } else {
      const min = Math.min(...players.map((p) => p.deaths));
      const tie = players.filter((p) => p.deaths === min).length > 1;
      players.forEach((p) => { p.winner = !tie && p.deaths === min; });
    }

    const me = players.find((p) => p.isMe);
    const anyWinner = players.some((p) => p.winner);
    // coop: non si vince contro qualcuno, la partita si porta a termine insieme
    r.title = coop ? t("web.coop_complete")
      : !me ? t("stats.arena_over")
      : me.winner ? t("web.you_win")
      : anyWinner ? t("web.you_lose") : t("web.draw");
    r.subtitle = t(coop ? "lobby.mode_coop" : arena ? "web.mode_arena" : "lobby.mode_versus");

    // colonne: una per giocatore, centrate
    const n = players.length;
    const cw = Math.min(arena ? 150 : 240, (W - 40) / n);
    players.forEach((p, i) => { p.x = Math.round(W / 2 + (i - (n - 1) / 2) * cw); });
    r.players = players;
    r.arena = arena;
    r.coop = coop;
    r.vs = !coop && !arena && n === 2;
    r.panelW = coop ? 420 : Math.min(W - 24, n * cw + 30);

    if (coop) {
      // in coop si gioca insieme: nel riquadro le statistiche della squadra, tre colonne
      // con l'etichetta sopra (presa dal testo "Kill di squadra: {v}" senza i due punti)
      const label = (key) => t(key, { v: "" }).replace(/[\s:]+$/, "");
      const cols = [
        [label("stats.team_kills"), d.teamKills],
        [label("stats.team_wipes"), d.wipes],
        [t("web.revives_col"), d.revives],
      ];
      r.coopCols = cols.map(([text], i) => ({ text, x: W / 2 + (i - 1) * 130 }));
      r.rows = cols.map(([, value], i) => ({
        render: (v) => String(v ?? 0), value: value ?? 0, x: r.coopCols[i].x, y: MP_NUM_Y, group: i,
      }));
      this.submitCoop(d, r);
    } else if (arena) {
      // arena: una sola colonna per giocatore, le equazioni risolte
      r.rows = players.map((p, i) => ({
        render: (v) => String(v ?? 0), value: p.kills, x: p.x, y: MP_NUM_Y, group: i,
        tint: p.winner ? 0xffd700 : 0xffffff,
      }));
    } else {
      r.rows = players.flatMap((p, i) => [
        { render: (v) => String(v ?? 0), value: p.kills, x: p.x - MP_STAT_DX, y: MP_NUM_Y, group: i,
          tint: p.winner ? 0xffd700 : 0xffffff },
        { render: (v) => String(v ?? 0), value: p.deaths, x: p.x + MP_STAT_DX, y: MP_NUM_Y, group: i,
          tint: p.winner ? 0xffd700 : 0xffffff },
      ]);
    }
  }

  /** etichette delle colonne, "VS", personaggi col nome e il "VINCE!" sopra i vincitori.
   *  Ritorna il tempo a cui la comparsa e' finita */
  createFighters(r, tNext) {
    this.mpLabels = [];
    if (!r.coop) {
      r.players.forEach((p, i) => {
        const cols = r.arena ? [[0, "web.solved_col"]] : [[-MP_STAT_DX, "web.kills_col"], [MP_STAT_DX, "web.deaths_col"]];
        for (const [dx, key] of cols) {
          const label = this.add.bitmapText(p.x + dx, MP_LABEL_Y, "gold10", t(key)).setOrigin(0.5)
            .setTint(0xa0a0b8).setAlpha(0);
          this.mpLabels.push({ obj: label, start: ROW_START + i * ROW_GAP });
        }
      });
    } else {
      r.coopCols.forEach((c, i) => {
        const label = this.add.bitmapText(c.x, MP_LABEL_Y, "gold10", c.text).setOrigin(0.5)
          .setTint(0xa0a0b8).setAlpha(0);
        this.mpLabels.push({ obj: label, start: ROW_START + i * ROW_GAP });
      });
    }
    this.vsText = r.vs ? this.shadowed(W / 2, (MP_LABEL_Y + MP_NUM_Y) / 2, "gold24", "VS", 0xff6a3a).setAlpha(0) : null;

    r.players.forEach((p, i) => {
      const skin = p.isMe ? mySkin(this, p.skin) : SKINS[p.skin] || SKINS[0];
      const [texture] = skin.anims.idle_down;
      // anello dorato sotto i piedi del vincitore
      const glow = this.add.ellipse(p.x, MP_FEET, 64, 18, 0xffd700, 0.16).setStrokeStyle(2, 0xffe066, 0.9).setAlpha(0);
      const shadow = this.add.ellipse(p.x, MP_FEET, 22 * MP_SCALE, 7 * MP_SCALE, 0x000000, 0.3).setAlpha(0);
      const skinShadow = skin.shadow
        ? this.add.image(p.x, 0, "shadow").setOrigin(0.5, 0).setScale(MP_SCALE).setAlpha(0) : null;
      const sprite = this.add.sprite(p.x, 0, texture, 0).setOrigin(0.5, 0).setScale(MP_SCALE).setAlpha(0);
      const short = p.name.length > MP_NAME_MAX ? `${p.name.slice(0, MP_NAME_MAX - 1)}.` : p.name;
      const name = this.shadowed(p.x, MP_FEET + 13, "gold12", r.arena ? `${p.rank}. ${short}` : short,
        p.isMe ? 0xffff64 : 0xffffff).setAlpha(0);
      // in coop nessun "VINCE!": la festa (anello, salti, coriandoli) resta, la scritta no
      const crown = p.winner && !r.coop ? this.shadowed(p.x, MP_FEET - MP_HEAD, "gold16", t("web.winner"), 0xffd700).setScale(0) : null;
      this.fighters.push({
        p, skin, shadow, glow, skinShadow, sprite, name, crown,
        start: ROW_START + (r.coop ? 0 : i) * ROW_GAP,
        frame: i * 2, frameT: 0, hopClock: i * 0.15,
      });
    });

    // coriandoli sui vincitori: uno scoppio e poi una pioggerella che cade su di loro
    this.winBurst = this.add.particles(0, 0, "px", {
      angle: { min: -130, max: -50 }, speed: { min: 120, max: 260 }, gravityY: 300,
      lifespan: { min: 1100, max: 1800 }, scale: { min: 1, max: 2 }, rotate: { min: 0, max: 360 },
      alpha: { start: 1, end: 0.2 }, tint: CONFETTI, emitting: false,
    }).setDepth(5);
    this.winRain = [];
    const anyWinner = r.players.some((p) => p.winner);
    if (anyWinner) {
      this.win = { start: tNext + STAMP_DELAY, done: false };
      tNext = this.win.start + WIN_IN;
    }
    return tNext;
  }

  /** prepara il punteggio per la classifica online: parte col bottone, una volta per partita */
  submit(mode, stats, ranking) {
    if (this.data_.submitted) return;
    // r.ranking e' gia' pronto: serve a non inviare un risultato peggiore del proprio record
    this.pendingScore = () => sendScore(getProfile().name, mode, stats, { ranking });
  }

  /** bottone "Invia punteggio": a invio riuscito lascia il posto alla posizione, se la rete
   *  non risponde resta li' per riprovare */
  async sendPending() {
    if (this.sending || !this.pendingScore) return;
    this.sending = true;
    this.blip.play();
    this.submitBtn.active = false;
    this.rankNote.setPosition(W / 2, this.positionY + 24).setText(t("web.rank_sending"));
    const result = await this.pendingScore();
    if (result !== "failed") this.data_.submitted = true; // anche se nel frattempo si e' usciti
    if (!this.sys.isActive() || this.leaving) return;
    this.sending = false;
    if (result === "failed") {
      this.submitBtn.active = true;
      this.rankNote.setText(t("web.rank_failed"));
      return;
    }
    this.pendingScore = null;
    this.submitBtn.setVisible(false);
    this.rankNote.setPosition(W / 2, this.positionY + 15)
      .setText(t({ beaten: "web.rank_beaten", local: "web.rank_local" }[result] ?? "web.rank_sent"));
    this.loadPosition(this.result.ranking);
  }

  /** coop: un documento per squadra, con i due nomi (in ordine alfabetico: name e mate).
   *  Lo possono inviare tutti e due i giocatori, con lo stesso ID ricavato da nomi e statistiche
   *  (uguali per entrambi: vengono dal MATCH_ENDED del server): il secondo invio trova il
   *  documento gia' creato e non lo duplica. Funziona anche se il compagno gioca dal .exe,
   *  che non invia niente. Una squadra che rifa' identiche kill, ace e rianimazioni non
   *  entra due volte, e in classifica sarebbe comunque la stessa riga. */
  submitCoop(d, r) {
    if (d.players.length !== 2) return;
    const teamKills = d.teamKills ?? 0;
    const wipes = d.wipes ?? 0;
    const revives = d.revives ?? 0;
    const [name, mate] = d.players.map((p) => String(p.name || "?").slice(0, 16)).sort();
    r.ranking = { mode: MODE.COOP, field: "teamKills", value: teamKills, player: { name, mate } };
    if (this.data_.submitted) return;
    const id = `coop_${hashText(`${name}\n${mate}`)}_${teamKills}_${wipes}_${revives}`;
    this.pendingScore = () => sendScore(name, MODE.COOP, { mate, teamKills, wipes, revives }, { id, ranking: r.ranking });
  }

  /** posizione in classifica: conta i giocatori con un record strettamente migliore */
  async loadPosition({ mode, field, value, dir, then, player = { name: getProfile().name } }) {
    const pos = await getPosition(mode, field, value, dir, then, player);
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
    changeScene(this, scene, data);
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
      // nel multiplayer i coriandoli sono solo per chi vince (updateFighters); niente festa
      // per una sconfitta (noConfetti)
      if (loud && !this.result.players && !this.result.noConfetti) {
        this.poppers[0].explode(45, 30, H + 4);
        this.poppers[1].explode(45, W - 30, H + 4);
        this.coinSfx.play();
      }
      if (this.result.grand) this.startGrand(loud);
    }
    // fine della storia: il titolo pulsa piano
    if (this.result.grand && kt >= 1) this.title.setScale(1 + 0.07 * Math.sin((T - TITLE_IN) * 4));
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
      this.rankNote.setAlpha(Math.min(1, this.rankNote.alpha + dt * 4));
      this.hintText?.setAlpha(Math.min(1, this.hintText.alpha + dt * 3));
      const a = clamp01((T - this.revealEnd) / 0.3);
      this.setButtonsAlpha(a);
      this.buttonsOn = true;
    }
    if (this.buttonsOn) for (const b of this.buttons) b.update(dt, this.input.activePointer, this.isTouch);
    this.updateHero(dt);
    if (this.result.players) this.updateFighters(dt, T, kp, loud);
  }

  /** multiplayer: etichette, personaggi che entrano con la loro colonna, poi il vincitore */
  updateFighters(dt, T, kp, loud) {
    for (const l of this.mpLabels) l.obj.setAlpha(clamp01((T - l.start) / ROW_IN));
    this.vsText?.setAlpha(kp).setScale(1 + 0.04 * Math.sin(T * 4));

    const win = this.win;
    let kw = 0;
    if (win) {
      kw = clamp01((T - win.start) / WIN_IN);
      if (kw > 0 && !win.done) {
        win.done = true;
        if (loud) {
          this.coinSfx.play();
          this.cameras.main.shake(120, 0.005);
        }
        for (const f of this.fighters) {
          if (!f.p.winner) continue;
          if (loud) this.winBurst.explode(40, f.p.x, MP_FEET - 40);
          this.winRain.push(this.add.particles(0, 0, "px", {
            x: { min: f.p.x - 40, max: f.p.x + 40 }, y: MP_FEET - 110,
            speedY: { min: 25, max: 55 }, speedX: { min: -12, max: 12 }, gravityY: 20,
            lifespan: { min: 1600, max: 2400 }, scale: { min: 1, max: 1.8 }, rotate: { min: 0, max: 360 },
            alpha: { start: 1, end: 0 }, tint: CONFETTI, frequency: 90,
          }).setDepth(5));
        }
      }
    }

    for (const f of this.fighters) {
      const skin = f.skin;
      f.frameT += dt;
      if (f.frameT >= skin.frameTime) { f.frameT = 0; f.frame++; }
      const [, row, flip, count] = skin.anims.idle_down;
      f.sprite.setFrame(row * skin.cols + (f.frame % count)).setFlipX(flip);

      // entrata: cade un poco dall'alto insieme alla sua colonna
      const ke = clamp01((T - f.start) / ROW_IN);
      const drop = (1 - Cubic.Out(ke)) * -18;
      // vincitore: saltella; gli altri si scuriscono quando si scopre chi ha vinto
      let lift = 0;
      if (f.p.winner && kw > 0) {
        f.hopClock += dt;
        const ph = f.hopClock % WIN_HOP_EVERY;
        if (ph < HOP_TIME) lift = 16 * Math.sin((Math.PI * ph) / HOP_TIME);
      }
      const dim = win && !f.p.winner ? 0.5 * kw : 0;
      const top = Math.round(MP_FEET - 43 * MP_SCALE - lift + drop); // piedi a 43 px dall'alto del frame
      f.sprite.setY(top).setAlpha(ke * (1 - dim));
      if (dim > 0) f.sprite.setTint(0x8c8ca0); else f.sprite.clearTint();
      f.skinShadow?.setY(top).setAlpha(ke * (1 - dim));
      const ks = 1 - lift / 40;
      f.shadow.setSize(22 * MP_SCALE * ks, 7 * MP_SCALE * ks).setAlpha(0.3 * ke * ks);
      f.name.setAlpha(ke * (1 - dim));
      if (f.p.winner) {
        f.glow.setAlpha(kw * (0.7 + 0.3 * Math.sin(T * 5)));
        f.crown?.setScale(kw >= 1 ? 1 + 0.06 * Math.sin(T * 5) : Back.Out(kw)).setY(MP_FEET - MP_HEAD - lift);
      }
    }
  }

  /** salto di gioia del personaggio (se e' gia' in aria riparte da terra) */
  hop() {
    this.hopT = 0;
  }

  updateHero(dt) {
    if (!this.hero) return;
    const skin = this.skin;
    this.heroFrameT += dt;
    if (this.heroFrameT >= skin.frameTime) { this.heroFrameT = 0; this.heroFrame++; }
    const [, row, flip, count] = skin.anims.idle_down;
    this.hero.setFrame(row * skin.cols + (this.heroFrame % count)).setFlipX(flip);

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
