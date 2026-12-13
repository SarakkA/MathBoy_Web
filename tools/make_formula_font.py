"""Font delle formule della modalita' Sistemi: Trebuchet MS disegnato senza sfumature
(stile pixel art), scelto tra i font di prova al posto del Gold, dove il 3 sembrava un 8.
Genera i font bitmap (BMFont .xml + .png, come assets/fonts/gold*.xml) nelle tre misure che
usa MathText (testo sulla riga, numeratore/denominatore, terzo livello), con le cifre alte
quanto quelle del Gold, e aggiunge le misure dell'inchiostro delle cifre in
assets/fonts/metrics.json. Serve il TTF di Windows (C:/Windows/Fonts/trebuc.ttf).

    python tools/make_formula_font.py

Con --name e --file converte un altro TTF, per provare font diversi:

    python tools/make_formula_font.py --name pxjersey --file path/Jersey10-Regular.ttf
"""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "fonts"
WIN = Path("C:/Windows/Fonts")

# nome dei font in Phaser (trebuc16, trebuc12, trebuc10), file, pixel (senza sfumature)?
NAME, FILE, PIXEL = "trebuc", "trebuc.ttf", True
# altezza dell'inchiostro delle cifre per livello (Gold: gold16 = 11 px, gold12 = 8, gold10 = 7)
LEVELS = [("16", 11), ("12", 8), ("10", 7)]
CHARS = [chr(c) for c in range(32, 127)] + ["×", "÷", "²", "·", "Δ", "λ", "ρ"]  # lettere greche: modalita' Fisica
PAD = 1
# il trattino "-" di MathText si disegna col segno meno vero (U+2212): piu' largo e all'altezza
# del "+"; a queste misure il trattino di molti font sembra un puntino
DRAW_AS = {"-": "−"}


# la "I" del Trebuchet e' una barretta: in V = RI (Fisica) sembrava un valore assoluto.
# Le si aggiungono le grazie, SERIF px per lato sopra e sotto
SERIF = {"16": 2, "12": 1, "10": 1}


def with_serifs(font, mode, line_h, n):
    """(immagine, larghezza) della "I" con le grazie"""
    img = Image.new("L", (40, line_h), 0)
    d = ImageDraw.Draw(img)
    d.fontmode = mode
    d.text((n + 1, 0), "I", font=font, fill=255)
    left, top, right, bottom = img.getbbox()
    for y in (top, bottom - 1):
        d.line((left - n, y, right - 1 + n, y), fill=255)
    adv = right + n - (left - n) + 2
    return img.crop((left - n - 1, 0, left - n - 1 + adv + PAD + 2, line_h)), adv


def digit_ink(font, mode):
    """righe (top, bottom) dell'inchiostro delle cifre, nella cella della riga"""
    ascent, descent = font.getmetrics()
    img = Image.new("L", (200, ascent + descent + 4), 0)
    d = ImageDraw.Draw(img)
    d.fontmode = mode
    d.text((2, 0), "0123456789", font=font, fill=255)
    box = img.getbbox()
    return box[1], box[3]


def fit_font(path, target, mode):
    """dimensione del TTF con le cifre alte target px"""
    best = None
    for size in range(6, 40):
        f = ImageFont.truetype(str(path), size)
        top, bottom = digit_ink(f, mode)
        h = bottom - top
        if best is None or abs(h - target) < abs(best[1] - target) or (h == target and best[1] != target):
            best = (size, h)
        if h > target + 1:
            break
    return ImageFont.truetype(str(path), best[0]), best[0]


def build(name, path, pixel, level, target):
    mode = "1" if pixel else "L"
    file = path.name
    font, size = fit_font(path, target, mode)
    ascent, descent = font.getmetrics()
    line_h = ascent + descent
    cells = []
    for ch in CHARS:
        glyph = DRAW_AS.get(ch, ch)
        if font.getbbox(glyph)[2] <= 0:
            glyph = ch  # il font non ha il segno meno: resta il trattino
        adv = max(1, round(font.getlength(glyph)))
        bbox = font.getbbox(glyph)
        w = max(adv, bbox[2]) + PAD
        img = Image.new("L", (w + 2, line_h), 0)
        d = ImageDraw.Draw(img)
        d.fontmode = mode
        d.text((0, 0), glyph, font=font, fill=255)
        if ch == "I" and pixel:
            img, adv = with_serifs(font, mode, line_h, SERIF[level])
        cells.append((ch, img, adv))
    # atlante: righe da 16 caratteri
    per_row = 16
    col_w = max(c[1].width for c in cells) + 1
    rows = (len(cells) + per_row - 1) // per_row
    atlas = Image.new("RGBA", (col_w * per_row, (line_h + 1) * rows), (255, 255, 255, 0))
    xml_chars = []
    for k, (ch, img, adv) in enumerate(cells):
        x, y = (k % per_row) * col_w, (k // per_row) * (line_h + 1)
        white = Image.new("RGBA", img.size, (255, 255, 255, 255))
        white.putalpha(img)
        atlas.alpha_composite(white, (x, y))
        xml_chars.append(
            f'  <char id="{ord(ch)}" x="{x}" y="{y}" width="{img.width}" height="{line_h}" '
            f'xoffset="0" yoffset="0" xadvance="{adv}" page="0"/>'
        )
    key = f"{name}{level}"
    atlas.save(OUT / f"{key}.png")
    xml = "\n".join([
        '<?xml version="1.0"?>',
        "<font>",
        f'<info face="{file}" size="{size}"/>',
        f'<common lineHeight="{line_h}" base="{ascent}" scaleW="{atlas.width}" scaleH="{atlas.height}" pages="1"/>',
        f'<pages><page id="0" file="{key}.png"/></pages>',
        f'<chars count="{len(cells)}">',
        *xml_chars,
        "</chars>",
        "</font>",
    ])
    (OUT / f"{key}.xml").write_text(xml, encoding="utf-8")
    top, bottom = digit_ink(font, mode)
    return key, {"lineHeight": line_h, "digitTop": top, "digitBottom": bottom}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", default=NAME, help="prefisso dei font in Phaser (default trebuc)")
    ap.add_argument("--file", default=str(WIN / FILE), help="TTF da convertire")
    args = ap.parse_args()
    metrics_path = OUT / "metrics.json"
    metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
    for level, target in LEVELS:
        key, m = build(args.name, Path(args.file), PIXEL, level, target)
        metrics[key] = m
        print("ok", key, m)
    metrics_path.write_text(json.dumps(metrics, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
