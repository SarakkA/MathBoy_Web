import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H } from "../config/settings.js";
import { t } from "../core/i18n.js";
import { getProfile } from "../core/profile.js";
import { MenuButton } from "../ui/menuBackground.js";
import { Arrow } from "../ui/extraMenus.js";
import { getTop, MODE } from "../net/leaderboard.js";
import { formatDuration } from "../core/utils.js";
import { changeScene } from "../ui/transitions.js";

const ROWS = 8;           // per pagina
const PAGES = 2;          // 1-8 e, con la freccina in basso, 9-16
const MORE_Y = 291;
const ROW_Y = 112;
const ROW_STEP = 22;
const POS_X = 110;
const NAME_X = 145;
const TABLE_RIGHT = 530;
const COL_STEP = 62;

// campagna: per voto, a pari voto (vanno a mezzi punti: capita spesso) chi ha fatto prima.
// Il voto come prima colonna, quella che decide l'ordine
const CAMPAIGN = {
  sortBy: "grade", dir: "DESCENDING", then: ["seconds", "ASCENDING"],
  columns: [["rank.grade_col", "grade"], ["Time", "seconds"], ["Coin", "coins"], ["Acc", "accuracy"]],
};

// come RANK_MODES di rank_state.py: campo di ordinamento, verso e colonne [etichetta, campo].
// Web e .exe scrivono nelle stesse classifiche (anche campagna e 1 Minuto).
// Prima i mondi della storia (si apre dal mondo Z), poi le modalita' extra.
const RANK_MODES = [
  { mode: MODE.Z, title: "menu.btn.world_z", ...CAMPAIGN },
  { mode: MODE.Q, title: "menu.btn.world_q", ...CAMPAIGN },
  { mode: MODE.ZX, title: "rank.world_zx", ...CAMPAIGN },
  { mode: MODE.QX, title: "rank.world_qx", ...CAMPAIGN },
  { mode: MODE.EQ, title: "rank.world_eq", ...CAMPAIGN },
  { mode: MODE.SURVIVOR, title: "Survivor", sortBy: "level", columns: [["Lvl", "level"], ["Kills", "kills"], ["Time", "seconds"]] },
  { mode: MODE.PARAMETRIC, title: "menu.btn.literal", sortBy: "coins", columns: [["Coins", "coins"], ["Time", "seconds"]] },
  { mode: MODE.ONE_MINUTE, title: "menu.btn.one_minute", sortBy: "kills", columns: [["Kills", "kills"]] },
  // solo web: Sistemi per tempo (solo partite finite), Coop per squadra ("name + mate")
  { mode: MODE.SYSTEMS, title: "menu.btn.systems", sortBy: "seconds", dir: "ASCENDING", columns: [["Time", "seconds"]] },
  { mode: MODE.MIRROR, title: "web.mirror", sortBy: "seconds", dir: "ASCENDING", columns: [["Time", "seconds"]] },
  { mode: MODE.COOP, title: "Coop", sortBy: "teamKills", columns: [["Kills", "teamKills"], ["Rev", "revives"], ["Ace", "wipes"]] },
];

const NAME_MAX = 16;
const TEAM_NAME_MAX = 10; // per nome, in coop: "Nome1 + Nome2" deve stare prima delle colonne

/** nome della riga: in coop i due della squadra */
function rowName(r) {
  if (r.mate == null) return String(r.name ?? "").slice(0, NAME_MAX);
  return `${String(r.name ?? "").slice(0, TEAM_NAME_MAX)} + ${String(r.mate).slice(0, TEAM_NAME_MAX)}`;
}

function cell(field, value) {
  if (field === "seconds") return value == null ? "-" : formatDuration(value);
  if (field === "accuracy") return value == null ? "-" : `${Math.round(value)}%`; // record vecchi senza il campo
  if (field === "grade") return value == null ? "-" : String(value);
  return String(value ?? 0);
}

/** Classifiche online (rank_state.py): una modalita' alla volta, si sfogliano
 *  con le frecce (o A/D, o toccando < >). I dati arrivano da Firestore, gli stessi
 *  del gioco desktop. */
export default class RankScene extends Phaser.Scene {
  constructor() {
    super("Rank");
  }

  /** dal menu si parte dalla prima pagina (mondo Z); dopo una partita dalla modalita' appena giocata */
  init(data) {
    const i = RANK_MODES.findIndex((m) => m.mode === data?.mode);
    this.index = Math.max(0, i);
  }

  create() {
    this.cameras.main.setBackgroundColor("#1e1e32");
    this.input.setDefaultCursor("default");
    this.isTouch = this.registry.get("inputMode") === "touch";
    this.blip = this.sound.add("blip_sfx", { volume: 0.25 });
    this.leaving = false;
    this.requestId = 0;
    this.myName = getProfile().name;

    this.title = this.add.bitmapText(W / 2, 40, "gold32", "").setOrigin(0.5).setTint(0xffd700);
    this.pageText = this.add.bitmapText(W / 2, 66, "gold10", "").setOrigin(0.5).setTint(0xaaaaaa);
    this.status = this.add.bitmapText(W / 2, ROW_Y + 60, "gold12", "").setOrigin(0.5).setTint(0xaaaaaa);
    this.table = null;
    this.rows = [];
    this.page = 0;
    this.more = null;         // freccina verso l'altra pagina, se c'e'
    this.moreText = this.add.bitmapText(W / 2 + 14, MORE_Y, "gold10", "").setOrigin(0, 0.5).setTint(0xaaaaaa);

    this.prevBtn = new MenuButton(this, 40, 25, 30, 30, "<", { onClick: () => this.change(-1) });
    this.nextBtn = new MenuButton(this, W - 70, 25, 30, 30, ">", { onClick: () => this.change(1) });
    this.menuBtn = new MenuButton(this, W / 2 - 50, H - 45, 100, 30, "menu", { onClick: () => this.leave() });
    this.buttons = [this.prevBtn, this.nextBtn, this.menuBtn];

    this.input.on("pointerdown", (p) => {
      this.isTouch = p.wasTouch;
      const b = this.buttons.find((x) => x.contains(p.x, p.y));
      if (b) b.onClick();
      else if (this.more?.contains(p.x, p.y)) this.more.press();
    });
    const kb = this.input.keyboard;
    kb.on("keydown", () => { this.isTouch = false; });
    kb.on("keydown-LEFT", () => this.change(-1));
    kb.on("keydown-A", () => this.change(-1));
    kb.on("keydown-RIGHT", () => this.change(1));
    kb.on("keydown-D", () => this.change(1));
    for (const k of ["DOWN", "S"]) kb.on(`keydown-${k}`, () => this.turnPage(1));
    for (const k of ["UP", "W"]) kb.on(`keydown-${k}`, () => this.turnPage(-1));
    kb.on("keydown-ESC", () => this.leave());

    this.show();
  }

  change(step) {
    if (this.leaving) return;
    this.blip.play();
    this.index = (this.index + step + RANK_MODES.length) % RANK_MODES.length;
    this.show();
  }

  /** dalle prime 8 posizioni alle seconde 8 e ritorno: le righe ci sono gia' tutte */
  turnPage(step) {
    const page = this.page + step;
    if (this.leaving || page < 0 || page * ROWS >= this.rows.length) return;
    this.blip.play();
    this.page = page;
    this.drawPage();
  }

  /** tabella della pagina aperta e, se c'e' altro da vedere, la freccina */
  drawPage() {
    const from = this.page * ROWS;
    this.drawTable(RANK_MODES[this.index], this.rows.slice(from, from + ROWS), from);
    this.more?.destroy();
    this.more = null;
    this.moreText.setText("");
    if (this.rows.length <= ROWS) return;
    const step = this.page === 0 ? 1 : -1;
    const other = (this.page + step) * ROWS;
    this.moreText.setText(`${other + 1}-${Math.min(other + ROWS, this.rows.length)}`);
    this.more = new Arrow(this, W / 2 - 4, MORE_Y, step, () => this.turnPage(step), 7, true);
    this.more.rect.setTo(W / 2 - 40, MORE_Y - 14, 92, 28); // anche toccando la scritta
  }

  /** titolo e intestazione subito, righe quando risponde Firestore */
  async show() {
    const cfg = RANK_MODES[this.index];
    this.title.setText(t(cfg.title));
    this.pageText.setText(`${this.index + 1} / ${RANK_MODES.length}`);
    this.rows = [];
    this.page = 0;
    this.drawPage();
    this.status.setText(t("web.loading"));

    // se nel frattempo si cambia modalita' o si esce, la risposta vecchia si butta
    const id = ++this.requestId;
    const rows = await getTop(cfg.mode, cfg.sortBy, cfg.dir || "DESCENDING", ROWS * PAGES, cfg.then);
    if (id !== this.requestId || !this.sys.isActive()) return;

    if (rows === null) this.status.setText(t("web.rank_offline"));
    else if (rows.length === 0) this.status.setText(t("web.rank_empty"));
    else this.status.setText("");
    this.rows = rows || [];
    this.drawPage();
  }

  /** from: quante posizioni ci sono prima della prima riga */
  drawTable(cfg, rows, from) {
    if (this.table) this.table.destroy();
    const objs = [];
    const n = cfg.columns.length;
    const colX = (i) => TABLE_RIGHT - (n - 1 - i) * COL_STEP;
    const text = (x, y, s, tint, ox = 0) =>
      objs.push(this.add.bitmapText(x, y, "gold12", s).setOrigin(ox, 0.5).setTint(tint));

    // intestazione
    const HEAD_Y = 90;
    text(POS_X, HEAD_Y, "Pos", 0xc8c8c8);
    text(NAME_X, HEAD_Y, "Name", 0xc8c8c8);
    cfg.columns.forEach(([label], i) => text(colX(i), HEAD_Y, t(label), 0xc8c8c8, 1));

    rows.forEach((r, row) => {
      const y = ROW_Y + row * ROW_STEP;
      // i propri punteggi in oro (in coop anche quelli fatti in squadra con altri)
      const mine = this.myName && (r.name === this.myName || r.mate === this.myName);
      const tint = mine ? 0xffd700 : 0xffffff;
      text(POS_X, y, String(from + row + 1), tint);
      text(NAME_X, y, rowName(r), tint);
      cfg.columns.forEach(([, field], i) => text(colX(i), y, cell(field, r[field]), tint, 1));
    });
    this.table = this.add.container(0, 0, objs);
  }

  leave() {
    if (this.leaving) return;
    this.leaving = true;
    this.blip.play();
    changeScene(this, "Menu");
  }

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    for (const b of this.buttons) b.update(dt, this.input.activePointer, this.isTouch);
    this.more?.update(dt, this.input.activePointer, this.isTouch);
  }
}
