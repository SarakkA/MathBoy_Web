// Costanti prese dalla versione Python (src/settings.py, player.py, level_base.py, ...).
export const LOGICAL_WIDTH = 640;
export const LOGICAL_HEIGHT = 360;

export const BLU = 0x003cff;
export const ROSSO = 0xdc3232;
export const VIOLA = 0xff00ff;
export const ORO = 0xffd23f;         // carica di potenza e radice

export const PLAYER_SPEED = 80;      // px/s, player.py
export const BULLET_SPEED = 150;     // px/s, player.py
export const BULLET_RADIUS = 7;      // bullet.py
export const HP_MAX = 500;           // game_manager.py default_data
export const LIVES = 3;
export const CONTACT_DPS = 40;       // HP/s persi a contatto con un nemico, level_base.py
export const DEATH_DURATION = 2;     // s di animazione morte prima di rinascere (player.py: 5)
export const ENEMY_SOLVE_DELAY = 1;  // s tra lo 0 e la sparizione del nemico, enemy_number.py
export const CHEST_FRAME_TIME = 0.15; // s per frame dell'apertura del baule, tesoro.py
export const TEXT_SPEED = 0.02;      // s per carattere del dialogo, interactable.py
export const CHARGE_TIME = 0.5;      // s di pressione per sparare × o ÷ (level_base.py min_charge_time)
export const POWER_TIME = 0.7;       // s in piu', dopo × o ÷, per arrivare a potenza o radice (solo web, run.canPow)

// profondita' (depth) dei livelli di disegno
export const DEPTH = {
  background: -10,
  floor: -5,       // scritte a terra
  shadow: -1,      // ombre e briciole
  // 0..altezza mappa: oggetti del mondo ordinati per y
  worldFx: 950,
  hud: 1000,
  dialog: 1500,
  overlay: 1800,
  cursor: 2000,
};

// il valore e' anche il simbolo mostrato nel testo fluttuante (floating_text.py)
// POW e ROOT (potenza e radice) esistono solo nella modalita' di prova Potenze e radici
export const Op = { ADD: "+", SUB: "-", MUL: "x", DIV: "÷", POW: "^", ROOT: "√" };
