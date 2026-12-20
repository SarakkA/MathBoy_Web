import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H } from "../config/settings.js";
import { WORLDS, STORY_ROW } from "../config/worlds.js";
import { SKINS } from "../config/skins.js";
import { t, LANGS, getLanguage, setLanguage } from "../core/i18n.js";
import { getProfile, isUnlocked, setPlayer, unlockAll } from "../core/profile.js";
import { newRun } from "../core/run.js";
import { shadowText } from "../core/utils.js";
import MenuBackground, { MenuButton } from "../ui/menuBackground.js";
import { changeScene } from "../ui/transitions.js";

const BTN_W = 80;
const BTN_H = 30;
const SPACING_X = 20;
const SPACING_Y = 40;
const START_Y = H / 2;
// riga EXTRA: le modalita' principali, bottoni grandi.
// scene = scena gia' portata sul web, null = ancora da fare
const EXTRA_ROW = [
  { label: "Survivor", scene: "Survivor" },
  { label: "MultiPlayer", scene: "MP" },     // apre la scelta Sfida / Coop online
  { label: "menu.btn.systems", scene: "Systems" },
];
// sotto: le modalita' in prova, bottoni piccoli
const TEST_ROW = [
  { label: "menu.btn.one_minute", scene: "OneMinute" },
  { label: "menu.btn.literal", scene: "Parametric" },
  { label: "web.mirror", scene: "Mirror" },
  { label: "web.training", scene: "Training" },
];
// bottoni provvisori ai lati di Classifiche e Credits: idee da provare, da togliere o
// spostare nelle righe sopra.
const DRAFT_ROW = [
  { label: "web.powers", scene: "Powers", x: 14, w: 104 },
  { label: "web.geometry", scene: "Geometry", x: 126, w: 100 },
  { label: "web.logs", scene: null, x: W - 86 - 130, w: 130 },
];
const TEST_W = 80;
const TEST_H = 18;
const TEST_SPACING_X = 8;
const TEST_Y = START_Y + BTN_H + SPACING_Y + BTN_H + 8;
// personaggio in alto a sinistra che guarda il mouse (menu_state.py animate_skin)
// multiplayer online: la coop si spegne qui se serve
const COOP_READY = true;
const DIRS = ["idle_left_up", "idle_up", "idle_right_up", "idle_right", "idle_down", "idle_left"];

/** Menu principale (menu_state.py): riga STORIA con i mondi, riga EXTRA con le modalita'
 *  (quelle non ancora portate restano grigie), Credits in basso,
 *  personaggio, nome, monete totali e bandierina della lingua. */
export default class MenuScene extends Phaser.Scene {
  constructor() {
    super("Menu");
  }

  init(data) {
    this.justUnlocked = Boolean(data?.unlocked);
    // Phaser tiene i dati dell'ultimo avvio se la scena riparte senza: va letto una volta sola
    if (data) delete data.unlocked;
  }

  create() {
    const profile = getProfile();
    this.bg = new MenuBackground(this);
    this.input.setDefaultCursor("default");
    this.blip = this.sound.add("blip_sfx", { volume: 0.25 });
    this.leaving = false;
    // Phaser riusa la stessa istanza della scena: senza questo, tornando dal multiplayer
    // restava il riquadro di prima (gia' distrutto), che bloccava i click e mandava
    // in errore update() a ogni frame
    this.mpPanel = null;

    // personaggio, nome e monete totali
    this.skinTime = 0;
    this.skinFrame = 0;
    this.skinShadow = this.add.image(24, -5, "shadow").setOrigin(0.5, 0);
    this.skinSprite = this.add.sprite(24, -5, "player", 0).setOrigin(0.5, 0);
    this.skinRect = new Phaser.Geom.Rectangle(0, 0, 48, 48);
    shadowText(this, 40, 20, "gold12", profile.name);
    this.add.image(18, 50, "coin", 0).setOrigin(0, 0.5);
    shadowText(this, 37, 52, "gold12", String(profile.totalScore)).setOrigin(0, 0.5);

    // bandierina della lingua in alto a destra: cambia lingua e ricarica il menu
    this.flag = this.add.image(W - 14, 12, `flag_${getLanguage()}`).setOrigin(0.5);
    this.flagRect = new Phaser.Geom.Rectangle(W - 26, 2, 24, 20);

    // titoli delle sezioni
    shadowText(this, W / 2, START_Y - 10, "gold12", t("menu.story")).setOrigin(0.5, 1);
    shadowText(this, W / 2, START_Y + BTN_H + SPACING_Y - 10, "gold12", t("menu.extra")).setOrigin(0.5, 1);

    // riga STORIA, collegata da linee (blu se entrambi i mondi sono giocabili)
    const rowX = (n, gap = SPACING_X) => W / 2 - (n * BTN_W + (n - 1) * gap) / 2;
    const x0 = rowX(STORY_ROW.length);
    const lines = this.add.graphics();
    this.buttons = STORY_ROW.map((w, i) => {
      const playable = isUnlocked(w.id);
      const btn = new MenuButton(this, x0 + i * (BTN_W + SPACING_X), START_Y, BTN_W, BTN_H, t(w.labelKey), {
        active: playable,
        onClick: () => this.startWorld(w.id),
      });
      btn.worldId = w.id;
      return btn;
    });
    for (let i = 0; i < this.buttons.length - 1; i++) {
      const a = this.buttons[i];
      const b = this.buttons[i + 1];
      const y = START_Y + BTN_H / 2;
      lines.lineStyle(3, 0x000000, 90 / 255).lineBetween(a.rect.centerX + 2, y + 2, b.rect.centerX + 2, y + 2);
      lines.lineStyle(3, a.active && b.active ? 0x6464c8 : 0x505050, 1).lineBetween(a.rect.centerX, y, b.rect.centerX, y);
    }

    // riga EXTRA (grandi) e modalita' in prova (piccole): si sbloccano finendo la storia
    // (mondo Equazioni)
    const extraOpen = isUnlocked("EXTRA");
    const modeButton = (m, x, y, w, h, font) => {
      const btn = new MenuButton(this, x, y, w, h, t(m.label), {
        active: Boolean(m.scene) && extraOpen,
        onClick: () => this.startMode(m.scene),
        font,
      });
      btn.locked = Boolean(m.scene) && !btn.active;
      return btn;
    };
    const x1 = rowX(EXTRA_ROW.length);
    const x2 = W / 2 - (TEST_ROW.length * TEST_W + (TEST_ROW.length - 1) * TEST_SPACING_X) / 2;
    this.extras = [
      ...EXTRA_ROW.map((m, i) => modeButton(m, x1 + i * (BTN_W + SPACING_X), START_Y + BTN_H + SPACING_Y, BTN_W, BTN_H)),
      ...TEST_ROW.map((m, i) => modeButton(m, x2 + i * (TEST_W + TEST_SPACING_X), TEST_Y, TEST_W, TEST_H, "gold10")),
      ...DRAFT_ROW.map((m) => modeButton(m, m.x, H - BTN_H - 2, m.w, TEST_H, "gold10")),
    ];

    // in basso al centro: Classifiche (sempre aperte) e Credits
    // (sul desktop accanto c'e' Esci, che nel browser non serve)
    const bottomY = H - BTN_H - 8;
    this.rankBtn = new MenuButton(this, W / 2 - BTN_W - 5, bottomY, BTN_W, BTN_H, t("menu.btn.leaderboards"), {
      onClick: () => this.goTo("Rank"),
    });
    this.creditsBtn = new MenuButton(this, W / 2 + 5, bottomY, BTN_W, BTN_H, t("menu.btn.credits"), {
      onClick: () => this.goTo("Credits"),
    });

    // messaggi (mondo bloccato, in arrivo...) tra le modalita' in prova e i bottoni in basso
    this.error = this.add.bitmapText(W / 2, (TEST_Y + TEST_H + bottomY) / 2 + 1, "gold12", "").setOrigin(0.5).setTint(0xff4040);
    this.errorTimer = 0;

    // tenere premuto per 2 secondi il titolo "MathBoy" (anche col dito) o il tasto T sblocca
    // tutto: chi sa gia' giocare va subito alle modalita' extra e al multiplayer
    this.tHold = null;
    this.titleHold = null;
    this.input.keyboard.on("keydown-T", () => { if (this.tHold === null) this.tHold = 0; });
    this.input.keyboard.on("keyup-T", () => { this.tHold = null; });
    this.input.on("pointerup", () => this.stopTitleHold());
    if (this.justUnlocked) {
      this.showError(t("web.all_unlocked"));
      this.error.setTint(0xffd700);
      this.unlockGlow();
    }
    this.input.keyboard.on("keydown", () => { this.isTouch = false; });
    this.input.on("pointerdown", (p) => this.onPointer(p));
    this.isTouch = this.registry.get("inputMode") === "touch";
  }

  onPointer(p) {
    this.isTouch = p.wasTouch;
    this.registry.set("inputMode", p.wasTouch ? "touch" : "desktop");
    if (this.leaving) return;
    if (this.mpPanel) {
      const b = this.mpPanel.buttons.find((x) => x.contains(p.x, p.y));
      if (b && b.active) b.onClick();
      else if (b) this.showError(t("web.coming_soon"));
      return;
    }
    if (this.titleRect().contains(p.x, p.y)) {
      this.titleHold = 0;
      return;
    }
    if (this.flagRect.contains(p.x, p.y)) {
      const next = LANGS[(LANGS.indexOf(getLanguage()) + 1) % LANGS.length];
      setLanguage(next);
      this.blip.play();
      this.scene.restart();
      return;
    }
    if (this.skinRect.contains(p.x, p.y)) {
      const profile = getProfile();
      setPlayer(profile.name, (profile.skin + 1) % SKINS.length);
      this.blip.play();
      return;
    }
    for (const b of this.buttons) {
      if (!b.contains(p.x, p.y)) continue;
      if (b.active) b.onClick();
      else if (WORLDS[b.worldId] === undefined) this.showError(t("web.coming_soon"));
      else this.showError(t("web.locked_world"));
      return;
    }
    for (const b of this.extras) {
      if (!b.contains(p.x, p.y)) continue;
      if (b.active) b.onClick();
      else this.showError(t(b.locked ? "web.locked_extra" : "web.in_progress"));
      return;
    }
    if (this.rankBtn.contains(p.x, p.y)) this.rankBtn.onClick();
    if (this.creditsBtn.contains(p.x, p.y)) this.creditsBtn.onClick();
  }

  showError(text) {
    this.error.setText(text).setTint(0xff4040);
    this.errorTimer = 2;
  }

  /** tutto sbloccato: al posto del lampo a tutto schermo, un alone dorato dietro il titolo
   *  che si allarga e svanisce, e il messaggio che fa un piccolo salto */
  unlockGlow() {
    const b = this.bg.title.getBounds();
    const glow = this.add.ellipse(b.centerX, b.centerY, b.width + 24, b.height + 12, 0xffd700, 0.35).setScale(0.6);
    // sfondo e titolo hanno tutti profondita' 0: l'alone va sopra la mappa, sotto l'ombra del titolo
    this.children.moveTo(glow, this.children.getIndex(this.bg.titleShadow));
    this.tweens.add({
      targets: glow, scale: 1.15, alpha: 0, duration: 700, ease: "Quad.Out",
      onComplete: () => glow.destroy(),
    });
    this.tweens.add({ targets: this.error, scale: { from: 1.4, to: 1 }, duration: 300, ease: "Back.Out" });
  }

  /** il titolo che ondeggia, con un po' di margine per il dito */
  titleRect() {
    const b = this.bg.title.getBounds();
    return new Phaser.Geom.Rectangle(b.x - 8, b.y - 8, b.width + 16, b.height + 16);
  }

  stopTitleHold() {
    if (this.titleHold === null) return;
    this.titleHold = null;
    this.bg.title.clearTint().setScale(1);
  }

  /** trucco del titolo (o di T): tutto sbloccato, il menu si ricarica con i bottoni accesi */
  unlockEverything() {
    this.tHold = null;
    this.titleHold = null;
    unlockAll();
    this.sound.play("coin_sfx", { volume: 0.4 });
    this.scene.restart({ unlocked: true });
  }

  startWorld(id) {
    this.goTo("Level", { run: newRun(id, getProfile().skin) });
  }

  startMode(scene) {
    if (scene === "MP") this.openMpPanel();
    else this.goTo(scene);
  }

  /** riquadro di scelta del multiplayer online (menu_state.py: Online Sfida / Online Coop) */
  openMpPanel() {
    this.blip.play();
    const D = 1800;
    const bg = this.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setDepth(D);
    const box = this.add.rectangle(W / 2, H / 2 + 10, 300, 190, 0x1e1e37, 0.95).setStrokeStyle(2, 0xd2d2e6).setDepth(D);
    const title = this.add.bitmapText(W / 2, H / 2 - 62, "gold16", "MultiPlayer").setOrigin(0.5).setDepth(D + 1);
    const close = () => {
      [bg, box, title].forEach((o) => o.destroy());
      this.mpPanel.buttons.forEach((b) => b.destroy());
      this.mpPanel = null;
    };
    const buttons = [
      new MenuButton(this, W / 2 - 130, H / 2 - 38, 120, 34, t("menu.btn.online_versus"), {
        onClick: () => this.goTo("OnlineLobby", { mode: "pvp" }),
      }),
      new MenuButton(this, W / 2 + 10, H / 2 - 38, 120, 34, t("menu.btn.online_coop"), {
        active: COOP_READY, onClick: () => this.goTo("OnlineLobby", { mode: "coop" }),
      }),
      // versus fino a 5 giocatori: parte quando lo decide il primo entrato
      new MenuButton(this, W / 2 - 60, H / 2 + 6, 120, 34, t("web.online_arena"), {
        onClick: () => this.goTo("OnlineLobby", { mode: "arena" }),
      }),
      new MenuButton(this, W / 2 - 50, H / 2 + 60, 100, 30, t("web.back"), { onClick: () => { this.blip.play(); close(); } }),
    ];
    buttons.forEach((b) => b.setDepth(D + 2));
    this.mpPanel = { buttons, close };
  }

  /** transizione e cambio scena */
  goTo(scene, data) {
    if (this.leaving) return;
    this.leaving = true;
    this.blip.play();
    changeScene(this, scene, data);
  }

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    this.bg.update(dt);
    const pointer = this.input.activePointer;
    for (const b of [...this.buttons, ...this.extras, this.rankBtn, this.creditsBtn]) b.update(dt, pointer, this.isTouch && !this.mpPanel);
    if (this.mpPanel) this.mpPanel.buttons.forEach((b) => b.update(dt, pointer, this.isTouch));

    if (this.errorTimer > 0) {
      this.errorTimer -= dt;
      if (this.errorTimer <= 0) this.error.setText("");
    }

    if (this.tHold !== null) {
      this.tHold += dt;
      if (this.tHold >= 2) { this.unlockEverything(); return; }
    }
    if (this.titleHold !== null) {
      // il dito deve restare sul titolo; intanto il titolo si colora d'oro e si gonfia
      if (!pointer.isDown || !this.titleRect().contains(pointer.x, pointer.y)) {
        this.stopTitleHold();
      } else {
        this.titleHold += dt;
        const k = Math.min(1, this.titleHold / 2);
        const c = Phaser.Display.Color.Interpolate.ColorWithColor(
          { r: 255, g: 255, b: 255 }, { r: 255, g: 215, b: 0 }, 100, Math.round(k * 100));
        this.bg.title.setTint(Phaser.Display.Color.GetColor(c.r, c.g, c.b)).setScale(1 + 0.1 * k);
        if (this.titleHold >= 2) { this.unlockEverything(); return; }
      }
    }

    // personaggio che guarda il mouse
    const skin = SKINS[getProfile().skin] || SKINS[0];
    this.skinTime += dt;
    if (this.skinTime >= 0.12) { this.skinTime = 0; this.skinFrame++; }
    const angle = Math.atan2(pointer.y - 20, pointer.x - 24);
    const dir = this.isTouch ? "idle_down" : DIRS[Math.floor((angle + Math.PI) / (Math.PI / 3)) % 6];
    const [texture, row, flip, count] = skin.anims[dir];
    if (this.skinSprite.texture.key !== texture) this.skinSprite.setTexture(texture);
    this.skinSprite.setFrame(row * skin.cols + (this.skinFrame % count)).setFlipX(flip);
    this.skinShadow.setVisible(skin.shadow);
  }
}
