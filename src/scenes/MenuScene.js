import { LOGICAL_WIDTH as W, LOGICAL_HEIGHT as H } from "../config/settings.js";
import { WORLDS, STORY_ROW } from "../config/worlds.js";
import { SKINS } from "../config/skins.js";
import { t, setLanguage } from "../core/i18n.js";
import { getProfile, isUnlocked, setPlayer, unlockAll, owns } from "../core/profile.js";
import { IS_ITCH, ONLINE, VERSION, hasFeedback, openFeedback } from "../config/edition.js";
import { newRun } from "../core/run.js";
import { shadowText } from "../core/utils.js";
import MenuBackground, { MenuButton } from "../ui/menuBackground.js";
import ExtraShowcase from "../ui/extraMenus.js";
import ShopPanel from "../ui/ShopPanel.js";
import { mySkin, palettes } from "../core/outfit.js";
import SettingsPanel, { makeGearTexture } from "../ui/SettingsPanel.js";
import { changeScene } from "../ui/transitions.js";

const BTN_W = 80;
const BTN_H = 30;
const SPACING_X = 20;
const START_Y = H / 2;
const EXTRA_Y = START_Y + BTN_H + 52; // centro delle cartoline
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
    // cambiando lingua il menu si ricarica: le impostazioni restano aperte
    this.reopenSettings = Boolean(data?.settings);
    if (data) delete data.settings;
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
    // il soldino apre il mercato; gira da solo quando c'e' qualcosa che ci si puo' permettere
    this.coin = this.add.sprite(18, 50, "coin", 0).setOrigin(0, 0.5);
    this.coinText = shadowText(this, 37, 52, "gold12", String(profile.totalScore)).setOrigin(0, 0.5);
    this.shopLabel = shadowText(this, 18, 66, "gold10", t("web.shop")).setOrigin(0, 0.5);
    this.coinRect = new Phaser.Geom.Rectangle(8, 40, Math.max(70, this.coinText.main.width + 40), 36);
    this.coinTime = 0;
    this.canBuy = this.hasBargain();
    this.shop = null;

    // ingranaggio in alto a destra: impostazioni (lingua, volume)
    makeGearTexture(this);
    this.gear = this.add.image(W - 14, 13, "gear").setOrigin(0.5);
    this.gearRect = new Phaser.Geom.Rectangle(W - 30, 0, 30, 28);
    this.settings = null;

    // titoli delle sezioni
    shadowText(this, W / 2, START_Y - 10, "gold12", t("menu.story")).setOrigin(0.5, 1);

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

    // riquadro EXTRA: si sblocca finendo la storia (mondo Equazioni)
    shadowText(this, W / 2, EXTRA_Y - 34, "gold12", t("menu.extra")).setOrigin(0.5, 1);
    this.extraUi = new ExtraShowcase(this, EXTRA_Y, {
      extraOpen: isUnlocked("EXTRA"),
      onPick: (m) => this.startMode(m.scene),
      onError: (text) => this.showError(text),
    });
    const free = () => !this.leaving && !this.mpPanel && !this.settings && !this.shop;
    this.input.keyboard.on("keydown-LEFT", () => { if (free()) this.extraUi.key(-1); });
    this.input.keyboard.on("keydown-RIGHT", () => { if (free()) this.extraUi.key(1); });
    this.input.keyboard.on("keydown-ESC", () => { if (this.settings) this.closeSettings(); else if (this.shop) this.closeShop(); });

    // in basso al centro: Classifiche (sempre aperte) e Credits
    // (sul desktop accanto c'e' Esci, che nel browser non serve)
    const bottomY = H - BTN_H - 8;
    // (versione itch: classifiche spente, e il modulo di feedback se c'e')
    const bottomX = rowX(hasFeedback() ? 3 : 2, 10);
    this.rankBtn = new MenuButton(this, bottomX, bottomY, BTN_W, BTN_H, t("menu.btn.leaderboards"), {
      active: ONLINE,
      onClick: () => (ONLINE ? this.goTo("Rank") : this.showError(t("web.wip"))),
    });
    this.creditsBtn = new MenuButton(this, bottomX + BTN_W + 10, bottomY, BTN_W, BTN_H, t("menu.btn.credits"), {
      onClick: () => this.goTo("Credits"),
    });

    this.feedbackBtn = hasFeedback()
      ? new MenuButton(this, bottomX + 2 * (BTN_W + 10), bottomY, BTN_W, BTN_H, t("web.feedback"), { onClick: () => openFeedback(this) })
      : null;
    if (IS_ITCH) shadowText(this, W - 6, H - 6, "gold10", `v${VERSION}`).setOrigin(1, 1);

    // messaggi (mondo bloccato, in arrivo...): per due secondi prendono il posto della descrizione
    this.error = this.add.bitmapText(W / 2, bottomY - 19, "gold12", "").setOrigin(0.5).setTint(0xff4040);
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
    if (this.reopenSettings) this.openSettings(false);
  }

  openSettings(animate = true) {
    if (animate) {
      this.blip.play();
      this.tweens.add({ targets: this.gear, angle: this.gear.angle + 45, duration: 250, ease: "Back.Out" });
    }
    this.settings = new SettingsPanel(this, {
      onLanguage: (code) => {
        setLanguage(code);
        this.blip.play();
        this.scene.restart({ settings: true });
      },
      onClose: () => this.closeSettings(),
    });
  }

  closeSettings() {
    this.blip.play();
    this.settings.destroy();
    this.settings = null;
  }

  /** c'e' una skin non ancora comprata che si puo' pagare? */
  hasBargain() {
    return Object.entries(palettes(this)).some(([group, items]) =>
      Object.entries(items).some(([id, it]) => !owns(group, id) && it.price <= getProfile().totalScore));
  }

  openShop() {
    this.sound.play("coin_sfx", { volume: 0.3 });
    this.shop = new ShopPanel(this, { onClose: () => this.closeShop() });
  }

  closeShop() {
    this.blip.play();
    this.shop.destroy();
    this.shop = null;
    this.coinText.setText(String(getProfile().totalScore));
    this.canBuy = this.hasBargain();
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
    if (this.settings) {
      this.settings.handlePointer(p);
      return;
    }
    if (this.shop) {
      this.shop.handlePointer(p);
      return;
    }
    if (this.coinRect.contains(p.x, p.y)) {
      this.openShop();
      return;
    }
    if (this.titleRect().contains(p.x, p.y)) {
      this.titleHold = 0;
      return;
    }
    if (this.gearRect.contains(p.x, p.y)) {
      this.openSettings();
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
    if (this.extraUi.handlePointer(p)) return;
    if (this.rankBtn.contains(p.x, p.y)) this.rankBtn.onClick();
    if (this.creditsBtn.contains(p.x, p.y)) this.creditsBtn.onClick();
    if (this.feedbackBtn?.contains(p.x, p.y)) this.feedbackBtn.onClick();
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
    const blocked = this.isTouch || Boolean(this.mpPanel || this.settings || this.shop);
    for (const b of [...this.buttons, this.rankBtn, this.creditsBtn]) b.update(dt, pointer, blocked);
    this.feedbackBtn?.update(dt, pointer, blocked);
    this.extraUi.update(dt, pointer, blocked);
    if (this.settings) this.settings.update(dt, pointer, this.isTouch);
    if (this.shop) this.shop.update(dt, pointer, this.isTouch);
    const coinHover = !blocked && this.coinRect.contains(pointer.x, pointer.y);
    this.coinTime = coinHover || this.canBuy ? this.coinTime + dt : 0;
    this.coin.setFrame(Math.floor(this.coinTime / 0.12) % 6);
    this.shopLabel.main.setTint(coinHover ? 0xffe680 : 0xffffff);
    const gearHover = !blocked && this.gearRect.contains(pointer.x, pointer.y);
    if (gearHover) this.gear.setTint(0xffe680);
    else this.gear.clearTint();
    if (this.mpPanel) this.mpPanel.buttons.forEach((b) => b.update(dt, pointer, this.isTouch));

    this.extraUi.desc.setVisible(this.errorTimer <= 0);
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
    const skin = mySkin(this);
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
