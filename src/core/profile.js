// Profilo del giocatore salvato nel browser: nome, personaggio, mondi sbloccati, monete totali,
// record di Survivor, Parametrico e 1 Minuto. Nel gioco desktop queste cose stanno in memoria (game_manager.py:
// player_name, player_skin, unlocked_modes, total_score, records) e si perdono chiudendo il gioco.
//
// ?coins=500 (solo in locale) regala le monete per provare il mercato.
// ?unlock=all nell'indirizzo sblocca tutti i mondi (comodo per i test).

import { IS_ITCH, IS_LOCAL } from "../config/edition.js";

const KEY = "mathboy.profile";
const STORY = ["Z", "Q", "ZX", "QX", "EQ"];

// true = tutto gia' sbloccato (mondi e modalita' extra), per i test.
// false = progressione normale: Z -> Q -> ZX -> QX -> EQ -> modalita' extra.
export const UNLOCK_EVERYTHING = false;

const DEFAULT = { name: "", skin: 0, unlocked: { Z: true }, totalScore: 0, records: { survivor: 0, parametric: 0, oneMinute: 0 },
  // mercato: skin comprate ("hair.biondo": true) e indossate (un completo copre capelli e vestito)
  owned: {}, outfit: { hair: null, cloth: null, special: null } };

let profile = load();

function load() {
  let data = {};
  try { data = JSON.parse(window.localStorage.getItem(KEY)) || {}; } catch { /* storage bloccato */ }
  const p = {
    ...DEFAULT,
    ...data,
    unlocked: { ...DEFAULT.unlocked, ...(data.unlocked || {}) },
    records: { ...DEFAULT.records, ...(data.records || {}) },
    owned: { ...(data.owned || {}) },
    outfit: { ...DEFAULT.outfit, ...(data.outfit || {}) },
  };
  const gift = IS_LOCAL ? parseInt(new URLSearchParams(window.location.search).get("coins"), 10) : NaN;
  if (gift >= 0) p.totalScore = gift;
  if (new URLSearchParams(window.location.search).get("unlock") === "all") {
    for (const w of [...STORY, "EXTRA"]) p.unlocked[w] = true;
  }
  return p;
}

function save() {
  try { window.localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* storage bloccato */ }
}

export function getProfile() {
  return profile;
}

export function setPlayer(name, skin) {
  profile.name = name;
  profile.skin = skin;
  save();
}

// --- mercato --- (group: "hair", "cloth" o "special"; prezzi in assets/skins/palettes.json)

export function owns(group, id) {
  return Boolean(profile.owned[`${group}.${id}`]);
}

export function wearing() {
  return profile.outfit;
}

/** id null = toglie. Capelli e vestito si combinano; indossarne uno toglie il completo */
export function wearItem(group, id) {
  if (id && !owns(group, id)) return;
  profile.outfit = { ...profile.outfit, special: null, [group]: id };
  save();
}

/** scala le monete e indossa subito; false se non bastano o se la skin c'e' gia' */
export function buyItem(group, id, price) {
  if (owns(group, id) || profile.totalScore < price) return false;
  profile.totalScore -= price;
  profile.owned[`${group}.${id}`] = true;
  wearItem(group, id);
  return true;
}

/** trucco del menu (tenere premuto T): sblocca tutti i mondi */
export function unlockAll() {
  for (const w of [...STORY, "EXTRA"]) profile.unlocked[w] = true;
  save();
}

/** world: id di un mondo (Z, Q, ...) oppure "EXTRA" per le modalita' extra
 *  (su itch aperte da subito: chi prova il gioco non deve finire la storia per vederle) */
export function isUnlocked(world) {
  if (IS_ITCH && world === "EXTRA") return true;
  return UNLOCK_EVERYTHING || Boolean(profile.unlocked[world]);
}

/** fine di un mondo: somma le monete e sblocca il successivo. Ritorna il mondo appena sbloccato. */
export function completeWorld(nextWorld, coins) {
  profile.totalScore += coins;
  let newly = null;
  if (nextWorld && !profile.unlocked[nextWorld]) {
    // gia' aperto (le extra su itch): si salva ma non si annuncia
    if (!isUnlocked(nextWorld)) newly = nextWorld;
    profile.unlocked[nextWorld] = true;
  }
  save();
  return newly;
}

/** tiene il valore piu' alto per un record; true se e' un record nuovo (e non zero) */
function setRecord(key, value) {
  const old = profile.records[key] || 0;
  profile.records[key] = Math.max(old, value);
  return value > old;
}

/** fine del Parametrico: somma le monete e tiene il punteggio piu' alto (add_record_letterale).
 *  Ritorna true se e' un record nuovo. */
export function addParametricResult(coins) {
  profile.totalScore += coins;
  const isRecord = setRecord("parametric", coins);
  save();
  return isRecord;
}

/** fine del Survivor: somma le monete e tiene il livello piu' alto (add_record_survivor).
 *  Ritorna true se e' un record nuovo. */
export function addSurvivorResult(coins, level) {
  profile.totalScore += coins;
  const isRecord = setRecord("survivor", level);
  save();
  return isRecord;
}

/** fine del 1 Minuto: come il desktop le equazioni risolte si sommano alle monete totali,
 *  e si tiene il punteggio piu' alto (add_record_one_minute). Ritorna true se e' un record nuovo. */
export function addOneMinuteResult(kills) {
  profile.totalScore += kills;
  const isRecord = setRecord("oneMinute", kills);
  save();
  return isRecord;
}

/** fine di Geometria (modalita' di prova): vale chi prende piu' fasci, a parita' chi ci mette
 *  meno tempo. Il record resta solo in questo browser */
export function addGeometryResult(beams, time) {
  const old = profile.records.geometry;
  const isRecord = !old || beams > old.beams || (beams === old.beams && time < old.time);
  if (isRecord) {
    profile.records.geometry = { beams, time };
    save();
  }
  return { isRecord, best: profile.records.geometry };
}
