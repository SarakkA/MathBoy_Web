// Volume generale del gioco (tutti i suoni passano dal sound manager di Phaser).
// Parte da zero: si alza dalle impostazioni del menu ed e' ricordato nel browser.
const STORAGE_KEY = "mathboy.volume";
export const VOLUME_STEPS = 10;

export function getVolume() {
  let saved = null;
  try { saved = window.localStorage.getItem(STORAGE_KEY); } catch { /* storage bloccato */ }
  const v = parseFloat(saved);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

/** v da 0 a 1, arrotondato ai gradini della barra */
export function setVolume(game, v) {
  const level = Math.round(Math.min(1, Math.max(0, v)) * VOLUME_STEPS) / VOLUME_STEPS;
  game.sound.volume = level;
  try { window.localStorage.setItem(STORAGE_KEY, String(level)); } catch { /* storage bloccato */ }
  return level;
}

export function applyVolume(game) {
  game.sound.volume = getVolume();
}
