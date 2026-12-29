// Edizione del gioco: "web" (GitHub Pages: classifica e multiplayer) o "itch" (tutto offline).
// Nel repo resta "web": la versione itch la crea tools/make_itch_zip.py, che cambia BUILD
// solo nella copia dentro lo zip. In locale si prova con ?edition=itch nell'indirizzo.
const BUILD = "web";

/** gioco aperto dal proprio computer: valgono i parametri di prova nell'indirizzo */
export const IS_LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
const asked = IS_LOCAL ? new URLSearchParams(window.location.search).get("edition") : null;

export const IS_ITCH = (asked || BUILD) === "itch";
/** classifica e multiplayer: nella versione itch non parte nessuna richiesta di rete */
export const ONLINE = !IS_ITCH;
/** versione mostrata nel menu di itch: da alzare a ogni zip caricato */
export const VERSION = "0.2";
/** modulo di feedback (itch). Vuoto = il bottone Feedback non compare */
export const FEEDBACK_URL = "";

export const hasFeedback = () => IS_ITCH && FEEDBACK_URL !== "";

/** apre il modulo in una scheda nuova. Al rilascio e non alla pressione: sui telefoni il
 *  browser blocca le finestre aperte mentre il dito e' ancora giu' */
export function openFeedback(scene) {
  scene.input.once("pointerup", () => window.open(FEEDBACK_URL, "_blank", "noopener"));
}
