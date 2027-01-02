import { LOGICAL_WIDTH, LOGICAL_HEIGHT } from "./config/settings.js";
import { keepGameFitted } from "./core/viewport.js";
import { startMusic } from "./core/music.js";
import { ONLINE, RANKING } from "./config/edition.js";
import { applyVolume } from "./core/audio.js";
import BootScene from "./scenes/BootScene.js";
import IntroScene from "./scenes/IntroScene.js";
import MenuScene from "./scenes/MenuScene.js";
import LevelScene from "./scenes/LevelScene.js";
import BossScene from "./scenes/BossScene.js";
import StatsScene from "./scenes/StatsScene.js";
import SurvivorScene from "./scenes/SurvivorScene.js";
import CreditsScene from "./scenes/CreditsScene.js";
import RankScene from "./scenes/RankScene.js";
import ParametricScene from "./scenes/ParametricScene.js";
import OneMinuteScene from "./scenes/OneMinuteScene.js";
import SystemScene from "./scenes/SystemScene.js";
import MirrorScene from "./scenes/MirrorScene.js";
import TrainingScene from "./scenes/TrainingScene.js";
import PowersTowerScene from "./scenes/PowersTowerScene.js";
import GeometryScene from "./scenes/GeometryScene.js";
import OnlineLobbyScene from "./scenes/OnlineLobbyScene.js";
import VersusScene from "./scenes/VersusScene.js";
import CoopScene from "./scenes/CoopScene.js";
import PauseScene from "./scenes/PauseScene.js";
import TransitionScene from "./scenes/TransitionScene.js";

// Superficie logica 640x360 come il desktop, scalata per riempire la finestra.
// AUTO = WebGL, con ripiego automatico su Canvas 2D se WebGL e' disattivato.
// Esposto su window per il debug dalla console del browser.
window.game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: LOGICAL_WIDTH,
  height: LOGICAL_HEIGHT,
  backgroundColor: "#53a03b",
  pixelArt: true,
  roundPixels: true,
  fps: { target: 60 },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: {
    mouse: { preventDefaultWheel: true },
    activePointers: 3, // multitocco: joystick + bottone insieme
  },
  scene: [BootScene, IntroScene, MenuScene, LevelScene, BossScene, SurvivorScene, ParametricScene, OneMinuteScene, SystemScene, MirrorScene, TrainingScene, PowersTowerScene, GeometryScene, StatsScene, CreditsScene,
    ...(ONLINE ? [OnlineLobbyScene, VersusScene, CoopScene] : []),
    ...(RANKING ? [RankScene] : []), // classifica (edition.js)
    PauseScene, // disegnata sopra la partita
    TransitionScene], // ultima: le transizioni coprono tutto
});

// riadatta il canvas a rotazioni, riduzione a icona, schermo intero e barre del browser
keepGameFitted(window.game);
// volume scelto nelle impostazioni del menu (parte da zero)
applyVolume(window.game);
// musica di sottofondo (versione itch)
startMusic(window.game);
