// Impaginatore di formule con i font bitmap, al posto del LaTeX (matplotlib) del desktop.
//
// Riceve un'espressione (Frac, Linear, Equation, ParamEquation: vedi src/math/) e ne dispone
// i pezzi (src/math/tokens.js) su una riga, tutti allineati sullo stesso asse orizzontale:
//
//        3x                  x               x + 1
//   -    ── + 5      oppure  ─ - 7 = 0       ───── = a²
//        2                   4                 b
//
// - testo (cifre, lettere, segni) centrato sull'inchiostro delle cifre;
// - frazioni con numeratore e denominatore piu' piccoli, impilati attorno a una barra di 1 px
//   che sta proprio sull'asse; numeratore e denominatore sono a loro volta righe di pezzi,
//   quindi le frazioni si possono annidare (ogni livello usa un font piu' piccolo);
// - esponenti piccoli, in alto a destra; radici con segno e barra fatti di rettangoli;
// - operatori (+, -, =) con qualche pixel d'aria ai lati, il meno iniziale attaccato.
//
// L'allineamento usa le misure dell'inchiostro delle cifre (assets/fonts/metrics.json):
// i font hanno spazio vuoto sopra e sotto, che impilando le righe sprecherebbe pixel.

let METRICS = {};

export function setFontMetrics(metrics) {
  METRICS = metrics || {};
}

// font di base per livello di annidamento: riga, numeratore/denominatore, terzo livello
// (e gli esponenti). Trebuchet senza sfumature (tools/make_formula_font.py), scelto fra i
// font di prova in tutte le modalita': nel Gold il 3 sembrava un 8
const DEFAULT_FONTS = ["trebuc16", "trebuc12", "trebuc10"];

const GAP = 1;      // pixel tra le cifre di una frazione e la barra
const OP_SPACE = 3; // aria ai lati di + - = (2 dentro le frazioni)
const SIGN_SPACE = 1;
const ROOT_HOOK = 4;   // px: gancio a sinistra del segno di radice
const ROOT_RISE = 4;   // px: tratto che sale

export default class MathText extends Phaser.GameObjects.Container {
  /** opzioni: color, intFont (testo sulla riga), fracFont (numeratore/denominatore) */
  constructor(scene, x, y, { color = 0x000000, intFont = null, fracFont = null } = {}) {
    super(scene, x, y);
    scene.add.existing(this);
    this.color = color;
    // font propri (il boss li ingrandisce), altrimenti quelli di base
    this.fonts = intFont || fracFont ? [intFont ?? "gold16", fracFont ?? "gold12", "gold10"] : null;
    this.textW = 0; // ingombro dell'inchiostro, centrato in (0, 0)
    this.textH = 0;
  }

  metrics(font) {
    return METRICS[font] || { digitTop: 0, digitBottom: 12 };
  }

  font(depth) {
    const fonts = this.fonts ?? DEFAULT_FONTS;
    return fonts[Math.min(depth, fonts.length - 1)];
  }

  /** expr: qualsiasi oggetto con toTokens().
   *  keepAxis: l'asse della riga resta in y = 0 invece di centrare il riquadro in verticale
   *  (i pezzi di una riga dei sistemi stanno cosi' sulla stessa linea anche con le frazioni);
   *  textTop / textBottom dicono quanto sporge sopra e sotto.
   *  highlight: colore dei pezzi con hl: true (i sistemi evidenziano cosi' la sostituzione);
   *  highlightShadow: ombra nera sotto quei pezzi, per leggerli anche sullo sfondo chiaro */
  setValue(expr, { keepAxis = false, highlight = null, highlightShadow = false } = {}) {
    this.removeAll(true);
    this.highlight = highlight;
    this.highlightShadow = highlightShadow;
    const row = this.layout(expr.toTokens(), 0);
    // centra il riquadro in (0, 0): orizzontalmente e, se la riga non e' simmetrica, anche in verticale
    const dx = Math.round(-row.width / 2);
    const dy = keepAxis ? 0 : Math.round(-(row.top + row.bottom) / 2);
    for (const it of row.items) this.place(it, dx, dy);
    this.textW = row.width;
    this.textH = row.bottom - row.top;
    this.textTop = row.top + dy;
    this.textBottom = row.bottom + dy;
    return this;
  }

  place(it, dx, dy) {
    if (this.highlightShadow && it.kind === "text" && it.color != null) {
      const shadow = this.scene.add.bitmapText(it.x + dx + 1, Math.round(it.y + dy) + 1, it.font, it.s).setTint(0x000000);
      shadow.isShadow = true;
      this.add(shadow.setScrollFactor(this.scrollFactorX, this.scrollFactorY));
    }
    const color = it.color ?? this.color;
    const piece = it.kind === "text"
      ? this.scene.add.bitmapText(it.x + dx, Math.round(it.y + dy), it.font, it.s).setTint(color)
      : this.scene.add.rectangle(it.x + dx, Math.round(it.y + dy), it.w, it.h ?? 1, color).setOrigin(0, 0);
    this.add(piece.setScrollFactor(this.scrollFactorX, this.scrollFactorY));
  }

  /** Phaser usa lo scroll factor di ogni pezzo, non quello del container: nell'HUD
   *  (scroll factor 0) devono averlo anche i pezzi */
  setScrollFactor(x, y = x) {
    return super.setScrollFactor(x, y, true);
  }

  /** dispone una riga di pezzi attorno all'asse y = 0; ritorna { items, width, top, bottom } */
  layout(tokens, depth) {
    if (typeof tokens === "string") tokens = [{ t: "text", s: tokens }];
    const font = this.font(depth);
    const m = this.metrics(font);
    const half = (m.digitBottom - m.digitTop) / 2;
    const textY = -(m.digitTop + m.digitBottom) / 2;
    const opSpace = depth === 0 ? OP_SPACE : 2;
    const items = [];
    let x = 0;
    let top = -half;
    let bottom = half;

    const addText = (s) => {
      items.push({ kind: "text", font, s, x, y: textY });
      x += this.measure(font, s);
    };

    for (const tok of tokens) {
      const first = items.length;
      if (tok.t === "text") {
        addText(tok.s);
      } else if (tok.t === "sign") {
        addText(tok.s);
        x += SIGN_SPACE;
      } else if (tok.t === "op") {
        x += opSpace;
        addText(tok.s);
        x += opSpace;
      } else if (tok.t === "sup") {
        // esponente: centro dell'inchiostro all'altezza del bordo alto delle cifre
        const sup = this.font(2);
        const sm = this.metrics(sup);
        items.push({ kind: "text", font: sup, s: tok.s, x, y: -half - (sm.digitTop + sm.digitBottom) / 2 });
        x += this.measure(sup, tok.s);
        top = Math.min(top, -half - (sm.digitBottom - sm.digitTop) / 2);
      } else if (tok.t === "pm") {
        // i font non hanno il ±: un + alzato con una barra sotto
        const w = this.measure(font, "+");
        items.push({ kind: "text", font, s: "+", x, y: textY - 2 });
        items.push({ kind: "bar", x: x + 1, y: Math.round(half) - 1, w: w - 2 });
        x += w + SIGN_SPACE;
      } else if (tok.t === "root") {
        const body = this.layout(tok.body, depth);
        const up = Math.floor(body.top) - 3;             // y della barra
        const down = Math.ceil(body.bottom);
        const mid = Math.round(down - Math.min(6, (down - up) / 2));
        if (tok.index) {
          // indice sopra il gancio, appena sovrapposto
          const f = this.font(2);
          const fm = this.metrics(f);
          if (items.length) x += 2;                      // 5³√x: il 5 non e' l'indice
          items.push({ kind: "text", font: f, s: tok.index, x, y: mid - 2 - fm.digitBottom });
          top = Math.min(top, mid - 2 - fm.digitBottom + fm.digitTop);
          x += Math.max(0, this.measure(f, tok.index) - ROOT_HOOK + 3);
        }
        const bar = (bx, by, w, h) => items.push({ kind: "bar", x: bx, y: by, w, h });
        bar(x, mid, 2, 1);                               // gancio che scende
        bar(x + 1, mid, 2, Math.ceil((down - mid) / 2));
        bar(x + 2, mid + Math.floor((down - mid) / 2), 2, down - mid - Math.floor((down - mid) / 2));
        const rows = down - up;                          // tratto che sale, a gradini
        for (let k = 0; k < ROOT_RISE; k++) {
          const y0 = down - Math.round(((k + 1) * rows) / ROOT_RISE);
          bar(x + ROOT_HOOK + k, y0, 1, down - Math.round((k * rows) / ROOT_RISE) - y0);
        }
        const bx = x + ROOT_HOOK + ROOT_RISE;
        bar(bx - 1, up, body.width + 3, 1);
        for (const it of body.items) items.push({ ...it, x: it.x + bx + 1 });
        top = Math.min(top, up);
        bottom = Math.max(bottom, body.bottom);
        x = bx + body.width + 3;
      } else if (tok.t === "frac") {
        const num = this.layout(tok.num, depth + 1);
        const den = this.layout(tok.den, depth + 1);
        const barW = Math.max(num.width, den.width) + 2;
        const numY = -GAP - num.bottom;  // asse del numeratore
        const denY = 1 + GAP - den.top;  // asse del denominatore
        const nx = x + Math.round((barW - num.width) / 2);
        const ndx = x + Math.round((barW - den.width) / 2);
        for (const it of num.items) items.push({ ...it, x: it.x + nx, y: it.y + numY });
        for (const it of den.items) items.push({ ...it, x: it.x + ndx, y: it.y + denY });
        items.push({ kind: "bar", x, y: 0, w: barW });
        top = Math.min(top, numY + num.top);
        bottom = Math.max(bottom, denY + den.bottom);
        x += barW;
      }
      // pezzo evidenziato (hl): tutto quello che ha prodotto prende il colore di evidenza
      if (tok.hl && this.highlight != null) for (let k = first; k < items.length; k++) items[k].color = this.highlight;
    }
    return { items, width: x, top, bottom };
  }

  /** larghezza di una stringa nel font bitmap (come BitmapText.width) */
  measure(font, s) {
    if (!this._probe) this._probe = this.scene.make.bitmapText({ x: 0, y: 0, font, text: "" }, false);
    this._probe.setFont(font).setText(s);
    return this._probe.width;
  }

  setColor(color) {
    this.color = color;
    for (const child of this.list) {
      if (child.isShadow) child.setVisible(false); // tutto di un colore: niente da evidenziare
      else if (child.type === "BitmapText") child.setTint(color);
      else if (child.setFillStyle) child.setFillStyle(color);
    }
    return this;
  }

  /** come BitmapText.setTint: chi riceve un'etichetta (valueLabel) non sa quale delle due e' */
  setTint(color) {
    return this.setColor(color);
  }

  destroy(fromScene) {
    this._probe?.destroy();
    this._probe = null;
    super.destroy(fromScene);
  }
}
