import { IS_ITCH } from "../config/edition.js";

// Musica di sottofondo (per ora solo nella versione itch: i file li prepara
// tools/make_music.py, che spiega anche perche' non stanno nel repo).
// Un solo elemento <audio>: il brano si scarica mentre suona, quindi l'avvio del gioco non
// rallenta e in memoria non resta niente (i suoni di Phaser si decodificano tutti interi).

const WORLD = { Z: "world_z", Q: "world_q", ZX: "world_zx", QX: "world_qx", EQ: "world_eq" };
// scena -> brano. Quelle che mancano (statistiche, pausa...) lasciano suonare quello di prima
const SCENES = {
  Intro: () => "menu",
  Menu: () => "menu",
  Level: (scene) => WORLD[scene.run?.world],
  Boss: () => "boss",
  Survivor: () => "survivor",
  OneMinute: () => "one_minute",
  Parametric: () => "library",
  Systems: () => "library",
  Mirror: () => "battle",
  Training: () => "world_eq",
};
const FADE = 0.6; // s per sfumare un brano nell'altro

export function startMusic(game) {
  if (!IS_ITCH) return;
  const audio = new Audio();
  audio.loop = true;
  audio.preload = "none";
  let current = null;   // brano caricato
  let wanted = null;    // brano della scena
  let gain = 0;         // sfumatura, da 0 a 1
  let hidden = false;
  let blocked = false;  // il browser vuole prima un click o un tasto

  const play = () => {
    audio.play().catch((e) => { if (e.name === "NotAllowedError") blocked = true; });
  };
  // click e tocchi "contano" al rilascio sui telefoni: si ascoltano entrambi
  for (const ev of ["pointerdown", "pointerup", "keydown"]) {
    window.addEventListener(ev, () => { blocked = false; });
  }
  game.events.on("hidden", () => { hidden = true; audio.pause(); });
  game.events.on("visible", () => { hidden = false; });

  game.events.once("ready", () => {
    for (const scene of game.scene.scenes) {
      const pick = SCENES[scene.sys.settings.key];
      if (pick) scene.sys.events.on("create", () => { wanted = pick(scene) || wanted; });
    }
  });

  game.events.on("step", (time, delta) => {
    if (!wanted || hidden) return;
    const volume = game.sound.volume;
    const dt = Math.min(delta / 1000, 0.05);
    if (current !== wanted) {
      gain = audio.paused ? 0 : Math.max(0, gain - dt / FADE);
      if (gain === 0) {
        current = wanted;
        audio.src = `assets/music/${current}.mp3`;
      }
    } else {
      gain = Math.min(1, gain + dt / FADE);
    }
    audio.volume = Math.min(1, volume * gain);
    // muto: fermo del tutto (su iPhone il volume dell'elemento non si puo' cambiare)
    if (volume === 0) { if (!audio.paused) audio.pause(); }
    else if (audio.paused && !blocked) { blocked = true; play(); }
    if (!audio.paused) blocked = false;
  });
}
