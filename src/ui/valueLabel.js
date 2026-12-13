import Frac from "../math/fraction.js";
import { Sym } from "../math/physics.js";
import { fitLabel } from "../core/utils.js";
import MathText from "./mathText.js";

const SYM_FONT = { gold10: "trebuc10", gold12: "trebuc12", gold16: "trebuc16" };

/** Etichetta di un valore di proiettile (pallina del selettore, colpo, schermata della
 *  modalita' Specchio), centrata in (x, y).
 *  Interi: testo bitmap su una riga, rimpicciolito se piu' largo di maxW.
 *  Frazioni: numeratore sopra e denominatore sotto (MathText), con il meno davanti. Una
 *  frazione scritta "-1/2" su una riga e poi rimpicciolita in pixel art non si legge piu'.
 *  Lettere della Fisica (Sym): nel font delle formule, perche' il Gold non ha ρ, λ e Δ.
 *  font: testo sulla riga (cifre intere e segno), fracFont: numeratore e denominatore. */
export function valueLabel(scene, x, y, value, { font = "gold12", fracFont = "trebuc10", maxW = Infinity, color = 0xffffff } = {}) {
  if (value instanceof Frac && !value.isInteger()) {
    return new MathText(scene, x, y, { color, intFont: font, fracFont }).setValue(value);
  }
  if (value instanceof Sym) {
    return new MathText(scene, x, y, { color, intFont: SYM_FONT[font] ?? "trebuc16" }).setValue(value);
  }
  return fitLabel(scene.add.bitmapText(x, y, font, String(value)).setOrigin(0.5).setTint(color), maxW);
}
