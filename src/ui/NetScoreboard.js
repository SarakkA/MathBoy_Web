import { LOGICAL_WIDTH as W, DEPTH } from "../config/settings.js";
import { SKINS } from "../config/skins.js";
import { mySkin } from "../core/outfit.js";

const HEAD = { x: 17, y: 16, w: 15, h: 16 };  // la testa nel primo frame di ogni personaggio
const PANEL_COLOR = 0x141428;
const PANEL_ALPHA = 0.62;
const BORDER_ALPHA = 0.3;
const ME_TINT = 0xffe68c;                      // come l'etichetta del proprio nome sulla mappa
const LEAD_TINT = 0xffd700;
const MEDALS = [0xffd700, 0xd2d2e6, 0xcd7f32];
const NO_MEDAL = 0x6a6a88;

// tabellone in alto al centro (versus e coop)
const BOARD_W = 224;
const BOARD_H = 44;
const BOARD_Y = 4;
const SIDE_DX = 58;                            // centro di ogni lato dal centro dello schermo
const NAME_MAX = 10;

// mini classifica in alto a sinistra (arena)
const RANK_X = 6;
const RANK_Y = 6;
const RANK_W = 132;
const ROW_H = 15;
const RANK_NAME_MAX = 9;

const short = (name, max) => (name.length > max ? `${name.slice(0, max - 1)}.` : name);

/** Punteggi della stanza nell'HUD delle partite online.
 *  - versus: tabellone con i due nomi (giocatore 1 a sinistra) e le kill sotto, solo numeri;
 *  - coop: i due nomi e sotto, al centro, le kill di squadra;
 *  - arena: mini classifica per kill che si riordina da sola.
 *  update() riceve lo stato a ogni frame; la grafica si ricostruisce solo se cambiano
 *  giocatori, nomi o personaggi, i numeri si aggiornano con un piccolo "salto". */
export default class NetScoreboard {
  constructor(scene, mode, myId) {
    this.scene = scene;
    this.mode = mode;          // "versus" | "coop" | "arena"
    this.myId = myId;
    this.key = "";
    this.objs = [];            // tutto quello che si butta a ogni ricostruzione
    this.nums = new Map();     // pid (o "team") -> { text, value }
    this.rows = new Map();     // arena: pid -> { container, y, bar, flash }
    this.bg = this.fixed(scene.add.graphics());
  }

  fixed(o) {
    return o.setScrollFactor(0).setDepth(DEPTH.hud);
  }

  /** testina del personaggio, centrata in (x, y) */
  head(p, x, y) {
    const skin = p.isMe ? mySkin(this.scene, p.skin) : SKINS[p.skin] || SKINS[0];
    const [texture, row] = skin.anims.idle_down;
    return this.scene.add.sprite(x - HEAD.x - HEAD.w / 2, y - HEAD.y - HEAD.h / 2, texture, row * skin.cols)
      .setOrigin(0).setCrop(HEAD.x, HEAD.y, HEAD.w, HEAD.h);
  }

  /** testina + nome centrati insieme attorno a cx */
  nameTag(p, cx, y) {
    const name = this.scene.add.bitmapText(0, y, "gold12", short(p.name, NAME_MAX)).setOrigin(0, 0.5)
      .setTint(p.isMe ? ME_TINT : 0xffffff);
    const total = HEAD.w + 3 + name.width;
    const x0 = Math.round(cx - total / 2);
    name.setX(x0 + HEAD.w + 3);
    return [this.head(p, x0 + HEAD.w / 2, y - 1), name];
  }

  clear() {
    this.objs.forEach((o) => o.destroy());
    this.objs = [];
    this.nums.clear();
    this.rows.clear();
    this.bg.clear();
  }

  panel(x, y, w, h) {
    this.bg.fillStyle(PANEL_COLOR, PANEL_ALPHA).fillRoundedRect(x, y, w, h, 6)
      .lineStyle(1, 0xd2d2e6, BORDER_ALPHA).strokeRoundedRect(x + 0.5, y + 0.5, w - 1, h - 1, 6);
  }

  /** numero grande che "salta" quando cresce */
  number(id, x, y, value, font = "gold24") {
    const text = this.fixed(this.scene.add.bitmapText(x, y, font, String(value)).setOrigin(0.5));
    this.objs.push(text);
    this.nums.set(id, { text, value });
    return text;
  }

  setNumber(id, value) {
    const n = this.nums.get(id);
    if (!n || n.value === value) return false;
    const up = value > n.value;
    n.value = value;
    n.text.setText(String(value));
    if (up) this.scene.tweens.add({ targets: n.text, scale: { from: 1.6, to: 1 }, duration: 260, ease: "Back.Out" });
    return up;
  }

  // --- versus e coop: tabellone ---

  buildBoard(players) {
    const x0 = W / 2 - BOARD_W / 2;
    this.panel(x0, BOARD_Y, BOARD_W, BOARD_H);
    players.slice(0, 2).forEach((p, i) => {
      const cx = W / 2 + (i === 0 ? -SIDE_DX : SIDE_DX);
      for (const o of this.nameTag(p, cx, BOARD_Y + 11)) this.objs.push(this.fixed(o));
      if (this.mode === "versus") this.number(p.pid, cx, BOARD_Y + 30, p.kills);
    });
    if (this.mode === "versus") {
      this.objs.push(this.fixed(this.scene.add.bitmapText(W / 2, BOARD_Y + 22, "gold16", "VS").setOrigin(0.5)
        .setTint(0xff6a3a)));
    } else {
      // coop: una sola cifra, quella della squadra, fra i due
      this.number("team", W / 2, BOARD_Y + 30, players[0]?.kills ?? 0);
    }
  }

  updateBoard(players) {
    if (this.mode === "coop") {
      this.setNumber("team", players[0]?.kills ?? 0);
      return;
    }
    const max = Math.max(...players.map((p) => p.kills));
    const leaders = players.filter((p) => p.kills === max).length;
    for (const p of players) {
      this.setNumber(p.pid, p.kills);
      // in testa (da solo) il numero e' dorato
      this.nums.get(p.pid)?.text.setTint(leaders === 1 && p.kills === max && max > 0 ? LEAD_TINT : 0xffffff);
    }
  }

  // --- arena: mini classifica ---

  buildRank(players) {
    for (const p of players) {
      const bar = this.scene.add.rectangle(0, 0, RANK_W - 6, ROW_H - 1, p.isMe ? ME_TINT : 0xffffff, p.isMe ? 0.16 : 0)
        .setOrigin(0, 0.5);
      const medal = this.scene.add.circle(10, 0, 6, NO_MEDAL);
      const pos = this.scene.add.bitmapText(10, 0, "gold10", "").setOrigin(0.5).setTint(0x191919);
      const head = this.head(p, 26, -1);
      const name = this.scene.add.bitmapText(36, 0, "gold12", short(p.name, RANK_NAME_MAX)).setOrigin(0, 0.5)
        .setTint(p.isMe ? ME_TINT : 0xffffff);
      const kills = this.scene.add.bitmapText(RANK_W - 12, 0, "gold12", String(p.kills)).setOrigin(0.5);
      const container = this.scene.add.container(RANK_X + 3, 0, [bar, medal, pos, head, name, kills])
        .setDepth(DEPTH.hud);
      container.setScrollFactor(0, 0, true);
      this.objs.push(container);
      this.nums.set(p.pid, { text: kills, value: p.kills });
      this.rows.set(p.pid, { container, bar, medal, pos, y: null, flash: 0, isMe: p.isMe });
    }
  }

  updateRank(players, dt) {
    // solo le kill; a pari kill resta l'ordine di prima (niente scambi a ogni frame)
    const prev = [...this.rows.keys()];
    const sorted = [...players].sort((a, b) => b.kills - a.kills || prev.indexOf(a.pid) - prev.indexOf(b.pid));
    const h = sorted.length * ROW_H + 8;
    this.bg.clear();
    this.panel(RANK_X, RANK_Y, RANK_W, h);

    let rank = 0;
    sorted.forEach((p, i) => {
      if (i === 0 || p.kills < sorted[i - 1].kills) rank = i + 1;   // pari merito: stessa posizione
      const row = this.rows.get(p.pid);
      if (!row) return;
      const target = RANK_Y + 4 + ROW_H / 2 + i * ROW_H;
      row.y = row.y === null ? target : row.y + (target - row.y) * Math.min(1, dt * 12);
      row.container.setY(Math.round(row.y));
      const color = p.kills > 0 ? MEDALS[rank - 1] ?? NO_MEDAL : NO_MEDAL;
      row.medal.setFillStyle(color);
      row.pos.setText(String(rank));
      if (this.setNumber(p.pid, p.kills)) row.flash = 1;
      // lampo sulla riga di chi ha appena fatto una kill
      if (row.flash > 0) row.flash = Math.max(0, row.flash - dt * 2.5);
      row.bar.setFillStyle(row.isMe ? ME_TINT : 0xffffff, (row.isMe ? 0.16 : 0) + 0.35 * row.flash);
      // il primo (con almeno una kill) ha la medaglia che pulsa piano
      row.medal.setScale(rank === 1 && p.kills > 0 ? 1 + 0.12 * Math.sin(this.scene.time.now / 180) : 1);
    });
    // la riga dell'ordine per la prossima volta
    this.rows = new Map(sorted.map((p) => [p.pid, this.rows.get(p.pid)]).filter(([, r]) => r));
  }

  /** players: [{ pid, name, skin, kills, isMe }] (in coop kills = quelle di squadra) */
  update(dt, players) {
    const list = this.mode === "arena" ? players : [...players].sort((a, b) => a.pid - b.pid);
    const key = list.map((p) => `${p.pid}:${p.name}:${p.skin}`).sort().join("|") + (this.mode === "arena" ? "" : `#${list.map((p) => p.pid).join(",")}`);
    if (key !== this.key) {
      this.key = key;
      this.clear();
      if (this.mode === "arena") this.buildRank(list);
      else this.buildBoard(list);
    }
    if (this.mode === "arena") this.updateRank(list, dt);
    else this.updateBoard(list);
  }
}
