// Tiene il canvas adattato alla finestra.
// Phaser misura il contenitore appena arriva l'evento di resize/rotazione, ma in quel
// momento il browser spesso ha ancora la misura vecchia (rotazione del telefono, ritorno
// dalla riduzione a icona, entrata/uscita dallo schermo intero, barre del browser che
// compaiono): il gioco restava piu' piccolo o piu' grande dello schermo. In piu'
// scale.refresh() da solo riusa l'ultima misura salvata, senza rileggerla.
// Qui, a ogni cambiamento, si rimisura piu' volte finche' il layout non si e' assestato.

const SETTLE_DELAYS = [0, 60, 150, 300, 600, 1000];

export function keepGameFitted(game) {
  let timers = [];

  const fit = () => {
    const scale = game.scale;
    const parent = scale.parent;
    if (!parent || !scale.canvas || document.hidden) return; // canvas: non ancora avviato
    const r = parent.getBoundingClientRect();
    // finestra ridotta a icona o in transizione: con misura 0 Phaser sballerebbe anche
    // la mappatura dei tocchi; si aspetta la misura vera
    if (r.width < 1 || r.height < 1) return;
    scale.getParentBounds(); // rilegge la misura del contenitore
    scale.refresh();
    // iOS a volte lascia la pagina scrollata dopo la rotazione
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  };

  const settle = () => {
    timers.forEach(clearTimeout);
    timers = SETTLE_DELAYS.map((ms) => setTimeout(fit, ms));
  };

  window.addEventListener("resize", settle);
  window.addEventListener("orientationchange", settle);
  window.screen?.orientation?.addEventListener?.("change", settle);
  window.visualViewport?.addEventListener("resize", settle);
  document.addEventListener("fullscreenchange", settle);
  document.addEventListener("webkitfullscreenchange", settle);
  window.addEventListener("pageshow", settle);
  window.addEventListener("focus", settle);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    // tornando dalla riduzione a icona Android esce dallo schermo intero:
    // al prossimo tocco lo si richiede di nuovo (src/core/input.js, tryFullscreen)
    game.registry.set("triedFullscreen", false);
    settle();
  });
}
