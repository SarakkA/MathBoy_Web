import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H } from "../config/settings.js";
import { SKINS } from "../config/skins.js";
import { mySkin } from "../core/outfit.js";
import { t } from "../core/i18n.js";
import { getProfile } from "../core/profile.js";
import { shadowText } from "../core/utils.js";
import Connection from "../net/connection.js";
import MenuBackground, { MenuButton } from "../ui/menuBackground.js";
import { changeScene } from "../ui/transitions.js";

const SLOT_W = 70;
const SLOT_GAP = 16;

// mappa del versus: nome in assets/maps e dell'arena sul server (MathBoy2/src/network/
// maps.py, VERSUS_MAP). Una sola mappa e quindi una sola coda (tools/make_versus_map.py)
export const VERSUS_MAP = "versus_map";
// coop e arena: la mappa di sempre (il server non le fa scegliere)
const DEFAULT_MAP = "multiplayer_map";

const MODES = ["pvp", "coop", "arena"];
const TITLES = { pvp: "lobby.mode_versus", coop: "lobby.mode_coop", arena: "web.mode_arena" };
// server pieno: nuovo tentativo ogni 10 s, piu' un po' di caso perche' chi aspetta non
// riprovi tutto nello stesso istante
const RETRY_MS = 10000;
const RETRY_JITTER_MS = 2000;
const CAPACITY = { pvp: 2, coop: 2, arena: 5 };

/** Coda online (online_state.py + lobby_state.py): connessione al server, nome e
 *  modalita', attesa degli altri giocatori. Allo START passa alla partita con la
 *  stessa connessione. data.mode: "pvp" (versus) | "coop" | "arena".
 *  Il versus si gioca sempre sulla VERSUS_MAP.
 *  In arena (versus fino a 5, sempre sulla multiplayer_map) la partita la fa partire
 *  il primo entrato (l'host) col bottone START, appena ci sono abbastanza giocatori. */
export default class OnlineLobbyScene extends Phaser.Scene {
  constructor() {
    super("OnlineLobby");
  }

  init(data) {
    this.mode = MODES.includes(data.mode) ? data.mode : "pvp";
  }

  create() {
    this.bg = new MenuBackground(this);
    this.bg.setTitleAlpha(0);
    this.add.rectangle(0, 0, W, H, 0x000000, 0.55).setOrigin(0);
    this.input.setDefaultCursor("default");
    this.isTouch = this.registry.get("inputMode") === "touch";

    shadowText(this, W / 2, 40, "gold24", t(TITLES[this.mode])).setOrigin(0.5);
    this.status = shadowText(this, W / 2, 80, "gold12", "").setOrigin(0.5);
    this.count = shadowText(this, W / 2, 98, "gold12", "").setOrigin(0.5);
    this.slots = this.add.container(0, 0);
    this.back = new MenuButton(this, W / 2 - 50, H - 50, 100, 30, t("web.back"), { onClick: () => this.leave() });
    // arena: bottone START (solo per l'host) e una riga che spiega chi lo preme
    this.hostPid = null;
    this.minPlayers = 3;
    this.startSent = false;
    this.inRoom = false;
    this.hint = shadowText(this, W / 2, 252, "gold12", "").setOrigin(0.5);
    this.startBtn = new MenuButton(this, W / 2 - 50, 266, 100, 28, t("web.arena_start"), {
      onClick: () => this.arenaStart(),
    }).setVisible(false);
    this.input.on("pointerdown", (p) => {
      this.isTouch = p.wasTouch;
      if (this.back.contains(p.x, p.y)) this.back.onClick();
      else if (this.startBtn.contains(p.x, p.y)) this.startBtn.onClick();
    });
    this.input.keyboard.on("keydown-ESC", () => this.leave());
    this.input.keyboard.on("keydown", (e) => {
      this.isTouch = false;
      if (e.key === "Enter") this.arenaStart();
    });

    this.myId = null;
    this.role = "all";
    this.players = [];       // [{ pid, name, skin }]
    this.capacity = CAPACITY[this.mode];
    this.leaving = false;
    this.started = false;
    this.animT = 0;
    this.net = null;
    this.retryAt = null;     // server pieno: istante del prossimo tentativo
    this.chosenMap = this.mode === "pvp" ? VERSUS_MAP : DEFAULT_MAP;
    // la mappa su cui si gioca davvero la dice il server (MAP); un server vecchio non
    // la manda, e allora si resta su quella di sempre
    this.serverMap = DEFAULT_MAP;
    this.connect();
  }

  connect() {
    // riprovando resta scritto "server pieno": niente sfarfallio fra i due messaggi
    if (this.retryAt === null) this.status.setText(t("online.connecting"));
    else this.count.setText(t("online.connecting"));
    this.retryAt = null;
    this.net = new Connection();
  }

  /** server pieno: conto alla rovescia, poi si riprova da soli. L'orologio e' quello vero:
   *  in una scheda in background il ciclo di Phaser si ferma e al ritorno si riprova subito */
  waitForSeat() {
    const now = performance.now();
    if (this.retryAt === null) {
      this.retryAt = now + RETRY_MS + Math.random() * RETRY_JITTER_MS;
      this.status.setText(t("web.server_full"));
      this.status.main.setTint(0xffc800);
      this.hint.setText(t("web.server_full_hint"));
    }
    if (now >= this.retryAt) this.connect();
    else this.count.setText(t("web.retry_in", { v: Math.ceil((this.retryAt - now) / 1000) }));
  }

  leave() {
    if (this.leaving || this.started) return;
    this.leaving = true;
    this.net?.close();
    changeScene(this, "Menu");
  }

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.bg.update(dt);
    this.back.update(dt, this.input.activePointer, this.isTouch);
    this.animT += dt;
    if (this.leaving || this.started || !this.net) return;

    if (this.net.status === "closed" && this.net.full && this.myId === null) {
      this.waitForSeat();
      return;
    }
    if (this.net.status === "closed") {
      this.hint.setText("");
      this.status.setText(this.myId === null ? t("online.conn_failed") : t("web.net_lost"));
      this.status.main.setTint(0xff6060);
      this.count.setText(this.myId === null ? t("web.server_off") : "");
      return;
    }

    const msgs = this.net.drain();
    for (let i = 0; i < msgs.length; i++) {
      const [type, ...f] = msgs[i];
      if (type === "ID") {
        this.myId = Number(f[0]);
        this.status.main.clearTint();
        this.hint.setText("");
        const profile = getProfile();
        // quinto campo: l'arena (solo versus; il server la ignora in coop)
        this.net.send("NAME", profile.name || "Player", profile.skin || 0, this.mode, this.chosenMap);
        this.status.setText(t(this.mode === "pvp" ? "lobby.waiting_opponent" : "lobby.waiting_players"));
      } else if (type === "LOBBY") {
        // LOBBY|presenti|capienza|pid:nome:skin;...   (arena: ...|host|minimo)
        this.capacity = Number(f[1]) || this.capacity;
        if (f.length > 3) {
          this.hostPid = Number(f[3]);
          this.minPlayers = Number(f[4]) || this.minPlayers;
        }
        this.startSent = false;
        this.players = (f[2] || "").split(";").filter(Boolean).map((entry) => {
          const a = entry.indexOf(":");
          const b = entry.lastIndexOf(":");
          return { pid: Number(entry.slice(0, a)), name: entry.slice(a + 1, b), skin: Number(entry.slice(b + 1)) || 0 };
        });
        this.drawSlots();
      } else if (type === "ROOM_NAMES") {
        this.players = f.map((entry) => {
          const a = entry.indexOf(":");
          const pid = Number(entry.slice(0, a));
          const old = this.players.find((p) => p.pid === pid);
          return { pid, name: entry.slice(a + 1), skin: old ? old.skin : 0 };
        });
        this.drawSlots();
      } else if (type === "SKINS") {
        this.applySkins(f[0] || "");
        this.drawSlots();
      } else if (type === "WAITING") {
        // la stanza e' nata: da qui niente piu' START
        this.inRoom = true;
        this.status.setText(t(this.mode === "arena" ? "lobby.starting" : "lobby.opponent_found"));
      } else if (type === "ROLE") {
        this.role = f[0];
      } else if (type === "MODE") {
        this.mode = f[0];
      } else if (type === "MAP") {
        this.serverMap = f[0];
      } else if (type === "START") {
        this.status.setText(t("lobby.starting"));
        this.started = true;
        // i messaggi arrivati dopo lo START sono gia' della partita: li rimetto in coda
        this.net.queue = msgs.slice(i + 1).concat(this.net.queue);
        const data = {
          net: this.net, myId: this.myId, duration: Number(f[0]) || 300, role: this.role, mode: this.mode,
          startAt: msgs[i].at ?? performance.now(),
          map: this.serverMap,
          names: Object.fromEntries(this.players.map((p) => [p.pid, p.name])),
          skins: Object.fromEntries(this.players.map((p) => [p.pid, p.skin])),
        };
        changeScene(this, this.mode === "coop" ? "Coop" : "Versus", data);
        return;
      } else if (type === "RESET") {
        this.status.setText(t("lobby.back_to_menu"));
        this.time.delayedCall(1200, () => this.leave());
      }
    }
    if (this.myId !== null) this.count.setText(`${this.players.length} / ${this.capacity}`);
    this.updateArenaStart(dt);
    this.animateSlots(dt);
  }

  get isHost() {
    return this.mode === "arena" && this.myId !== null && this.hostPid === this.myId;
  }

  canArenaStart() {
    return this.isHost && !this.inRoom && !this.startSent && this.players.length >= this.minPlayers;
  }

  /** l'host fa partire l'arena (click su START o Invio); il server ricontrolla tutto */
  arenaStart() {
    if (!this.canArenaStart() || this.leaving || this.started) return;
    this.startSent = true;
    this.sound.play("blip_sfx", { volume: 0.25 });
    this.net.send("ARENA_START");
  }

  updateArenaStart(dt) {
    if (this.mode !== "arena") return;
    const show = this.isHost && !this.inRoom;
    this.startBtn.setVisible(show);
    this.startBtn.active = this.canArenaStart();
    this.startBtn.update(dt, this.input.activePointer, this.isTouch);
    let hint = "";
    if (this.myId !== null && this.hostPid !== null && !this.inRoom) {
      hint = this.isHost ? t("web.arena_host_hint", { v: this.minPlayers }) : t("web.arena_wait_host");
    }
    this.hint.setText(hint);
  }

  applySkins(text) {
    for (const entry of text.split(";").filter(Boolean)) {
      const [pid, skin] = entry.split(":").map(Number);
      const p = this.players.find((q) => q.pid === pid);
      if (p) p.skin = skin || 0;
    }
  }

  /** un riquadro per posto: personaggio e nome, oppure "?" se il posto e' libero */
  drawSlots() {
    this.slots.removeAll(true);
    const n = Math.max(this.capacity, this.players.length);
    const x0 = W / 2 - (n * SLOT_W + (n - 1) * SLOT_GAP) / 2;
    this.sprites = [];
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (SLOT_W + SLOT_GAP);
      const p = this.players[i];
      const me = p && p.pid === this.myId;
      this.slots.add(this.add.rectangle(x, 130, SLOT_W, 110, 0x1e1e37, 0.85).setOrigin(0).setStrokeStyle(2, me ? 0xffc800 : 0xd2d2e6));
      if (!p) {
        this.slots.add(this.add.bitmapText(x + SLOT_W / 2, 185, "gold24", "?").setOrigin(0.5).setTint(0x6464a0));
        continue;
      }
      const skin = me ? mySkin(this, p.skin) : SKINS[p.skin] || SKINS[0];
      const [tex, row] = skin.anims.idle_down;
      if (skin.shadow) this.slots.add(this.add.image(x + SLOT_W / 2, 140, "shadow").setOrigin(0.5, 0));
      const spr = this.add.sprite(x + SLOT_W / 2, 140, tex, row * skin.cols).setOrigin(0.5, 0);
      this.slots.add(spr);
      this.sprites.push({ spr, skin, row });
      this.slots.add(this.add.bitmapText(x + SLOT_W / 2, 222, "gold12", p.name).setOrigin(0.5).setTint(me ? 0xffc800 : 0xffffff));
      if (this.mode === "arena" && p.pid === this.hostPid) {
        this.slots.add(this.add.bitmapText(x + SLOT_W / 2, 121, "gold10", t("web.arena_host")).setOrigin(0.5).setTint(0xffc800));
      }
    }
  }

  animateSlots() {
    if (!this.sprites) return;
    for (const s of this.sprites) {
      const count = s.skin.anims.idle_down[3];
      s.spr.setFrame(s.row * s.skin.cols + (Math.floor(this.animT / s.skin.frameTime) % count));
    }
  }
}
