"""Genera gli sheet dei personaggi con capelli e vestiti di altri colori.

    python tools/make_skins.py            zone per il gioco (assets/skins) e anteprime (skins_preview/)
    python tools/make_skins.py --mask     solo le zone riconosciute (capelli / vestito / accento)

I colori e i prezzi stanno in assets/skins/palettes.json: per aggiungere una skin basta una riga
li' (e il nome in src/config/webStrings.js). Va rilanciato solo per rivedere le anteprime o se
cambiano i disegni. I disegni di partenza (assets/sprites) non vengono toccati e contorni, pelle e occhi restano
uguali: cambiano solo i pixel di tre zone.
  hair    capelli
  cloth   ragazzo: giacca;    ninja (male): maglietta;         ragazza: maglietta e fermacapelli
  accent  ragazzo: maglietta; ninja (male): sciarpa e scarpe;  ragazza: zaino
"""

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SPRITES = ROOT / "assets" / "sprites"
OUT = ROOT / "skins_preview"


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def colors(text):
    return {rgb(h) for h in text.split()}


# ---------------------------------------------------------------- personaggi e zone

BROWN = colors("573a23 402717")
BLUE = colors("2c65b5 1d438a 0d205e")
PACK = colors("95426a 7b3155 8c3c62 3b122f 4e1a3f 43153b 230726 a27242 511c3a 66334b")  # zaino

CHARS = {
    "player": {
        "sheets": {"idle": "player_sprite_sheet"}, "frame": (48, 48), "cols": 6,
        "hair": BROWN, "cloth": set(), "accent": colors("a4a8b5 787e97"),
    },
    "woman": {
        "sheets": {a: f"woman_{a}" for a in ("idle", "walk", "death")}, "frame": (48, 64), "cols": 8,
        "hair": colors("6e2749 571748 310d35 913c51 120317 944859"),
        "cloth": colors("2a6957 3b804d"),
        "accent": colors("95426a 7b3155 8c3c62 6e2749 4e1a3f 43153b 3b122f"),
    },
    "male": {
        "sheets": {a: f"male_{a}" for a in ("idle", "walk", "death")}, "frame": (48, 64), "cols": 8,
        "hair": colors("3c295e 2c1d48 1d1133 22153a 140a26 150b26 160d25 0c0715"),
        "cloth": colors("32417f 3c548f 283070 1a1b41 22306a"),
        "accent": colors("ac3232 771313 771212 480f0f"),
    },
}
ZONES = ("hair", "cloth", "accent")
SHARED = rgb("6e2749")  # ragazza: stesso colore nei capelli e nello zaino


def player_zones(px, w, h, row, col):
    """capelli, giacca e scarpe del ragazzo hanno gli stessi marroni: si dividono per posizione"""
    zones = {}
    brown = [(x, y) for y in range(h) for x in range(w) if px[x, y][3] == 255 and px[x, y][:3] in BROWN]
    if not brown:
        return zones
    top = min(y for _, y in brown)
    for x, y in brown:
        if row == 9 and col == 2:      # a terra: la testa e' a destra, il corpo a sinistra
            zones[x, y] = "hair" if x >= 25 else "cloth"
            continue
        if y - top < 12:
            zones[x, y] = "hair"
        elif any(px[x, yy][3] == 255 and px[x, yy][:3] in BLUE for yy in range(top + 12, y)):
            continue                   # sotto i pantaloni: scarpa
        else:
            zones[x, y] = "cloth"
    # il piede alzato mentre cammina non ha i pantaloni sopra: e' una macchia staccata e bassa
    todo = {p for p, z in zones.items() if z == "cloth"} if row < 6 else set()
    while todo:
        blob, stack = [], [todo.pop()]
        while stack:
            x, y = stack.pop()
            blob.append((x, y))
            for q in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if q in todo:
                    todo.remove(q)
                    stack.append(q)
        if min(y for _, y in blob) - top >= 14:
            for q in blob:
                del zones[q]
    return zones


def woman_zone(px, w, h, x, y, hair):
    """colore in comune: capelli o zaino a seconda di quali colori ha piu' vicini"""
    score = 0
    for dy in range(-3, 4):
        for dx in range(-3, 4):
            xx, yy = x + dx, y + dy
            if not (0 <= xx < w and 0 <= yy < h) or px[xx, yy][3] == 0:
                continue
            c, k = px[xx, yy][:3], 1 / (dx * dx + dy * dy + 1)
            if c in PACK:
                score -= k
            elif c in hair and c != SHARED:
                score += k
    return "hair" if score > 0 else "accent"


def zones_of(char, sheet):
    """{(x, y): zona} per tutto lo sheet"""
    spec = CHARS[char]
    fw, fh = spec["frame"]
    zones = {}
    for row in range(sheet.height // fh):
        for col in range(sheet.width // fw):
            ox, oy = col * fw, row * fh
            frame = sheet.crop((ox, oy, ox + fw, oy + fh))
            px = frame.load()
            special = player_zones(px, fw, fh, row, col) if char == "player" else {}
            for y in range(fh):
                for x in range(fw):
                    if px[x, y][3] != 255:
                        continue
                    c = px[x, y][:3]
                    if char == "player" and c in BROWN:
                        z = special.get((x, y))
                    elif char == "woman" and c == SHARED:
                        z = woman_zone(px, fw, fh, x, y, spec["hair"])
                    else:
                        z = next((k for k in ("hair", "cloth", "accent") if c in spec[k]), None)
                    if z:
                        zones[ox + x, oy + y] = z
    return zones


# ---------------------------------------------------------------- colori

# capelli, vestiti e completi: colori (dal piu' scuro al piu' chiaro) e prezzo in monete.
# Lo stesso file lo legge il gioco (src/core/outfit.js)
PALETTES = json.loads((ROOT / "assets/skins/palettes.json").read_text(encoding="utf-8"))

lum = lambda c: 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]


def tones(source):
    """posizione 0..255 di ogni colore di partenza sulla scala, secondo la sua luminosita'"""
    lo, hi = min(map(lum, source)), max(map(lum, source))
    # con due soli toni gli estremi della scala staccherebbero troppo: si resta nel mezzo
    a0, a1 = (0.3, 0.72) if len(source) <= 2 else (0, 1)
    return {c: round(255 * (a0 + (a1 - a0) * (lum(c) - lo) / (hi - lo))) for c in source}


def ramp_color(stops, tone):
    p = tone / 255 * (len(stops) - 1)
    i = min(int(p), len(stops) - 2)
    return tuple(round(a + (b - a) * (p - i)) for a, b in zip(stops[i], stops[i + 1]))


def zone_sheet(char, sheet, zones):
    """quello che serve al gioco per ricolorare: rosso = zona (1 capelli, 2 vestito, 3 accento),
    verde = tono sulla scala dei colori; trasparente dove non cambia niente"""
    spec = CHARS[char]
    tone = {z: tones(spec[z] or BROWN) for z in ZONES}
    out = Image.new("RGBA", sheet.size)
    for (x, y), z in zones.items():
        out.putpixel((x, y), (ZONES.index(z) + 1, tone[z][sheet.getpixel((x, y))[:3]], 0, 255))
    return out


def recolor(sheet, zone_img, item):
    stops = {i + 1: [rgb(h) for h in item[z].split()] for i, z in enumerate(ZONES) if z in item}
    out = sheet.copy()
    px, zp = out.load(), zone_img.load()
    for y in range(sheet.height):
        for x in range(sheet.width):
            z, tone, _, a = zp[x, y]
            if a and z in stops:
                px[x, y] = (*ramp_color(stops[z], tone), 255)
    return out


def variants():
    yield "base", {}
    for group, label in (("hair", "capelli"), ("cloth", "vestito"), ("special", "speciale")):
        for name, item in PALETTES[group].items():
            yield f"{label}_{name}", item


# ---------------------------------------------------------------- anteprime

GRASS = (112, 160, 104, 255)
CELL = (26, 34)


def pose(char, sheets, anim, row, col):
    """ritaglio attorno al personaggio, con l'ombra per chi non ce l'ha nel disegno"""
    fw, fh = CHARS[char]["frame"]
    if char == "player":
        sheet, row = sheets["idle"], row + (3 if anim == "walk" else 0)
    else:
        sheet = sheets[anim]
    f = sheet.crop((col * fw, row * fh, col * fw + fw, row * fh + fh))
    return f.crop((11, 13, 11 + CELL[0], 13 + CELL[1]))


def poses(char, frame=0):
    # fronte, lato, schiena; poi la camminata di fronte
    rows = (0, 1, 2) if char == "player" else (0, 5, 3)
    n = CHARS[char]["cols"]
    return [("idle", r, frame % n) for r in rows] + [("walk", rows[0], frame % n), ("walk", rows[1], frame % n)]


def contact(char, made, frame=0, scale=3):
    """tutte le varianti di un personaggio in una tabella: 3 colonne, 5 pose ciascuna"""
    names = [n for n, _ in variants()]
    groups = [[n for n in names if n.startswith(p)] for p in ("capelli", "vestito", "speciale")]
    groups[2].insert(0, "base")
    bw, bh = CELL[0] * 5 + 6, CELL[1] + 8
    rows = max(map(len, groups))
    img = Image.new("RGBA", (bw * 3 * scale, bh * rows * scale), GRASS)
    d = ImageDraw.Draw(img)
    for gi, group in enumerate(groups):
        for ri, name in enumerate(group):
            x0, y0 = gi * bw, ri * bh
            for i, (anim, row, col) in enumerate(poses(char, frame)):
                p = pose(char, made[name], anim, row, col)
                p = p.resize((p.width * scale, p.height * scale), Image.NEAREST)
                img.alpha_composite(p, ((x0 + 3 + i * CELL[0]) * scale, (y0 + 7) * scale))
            d.text(((x0 + 4) * scale, y0 * scale + 4), name.replace("_", " "), fill=(20, 30, 20, 255), font_size=16)
    return img


def main():
    OUT.mkdir(exist_ok=True)
    for char, spec in CHARS.items():
        base = {a: Image.open(SPRITES / f"{f}.png").convert("RGBA") for a, f in spec["sheets"].items()}
        zones = {a: zones_of(char, s) for a, s in base.items()}
        if "--mask" in sys.argv:
            flat = {"hair": (255, 220, 0, 255), "cloth": (0, 200, 255, 255), "accent": (255, 0, 200, 255)}
            for a, s in base.items():
                m = s.copy()
                for xy, z in zones[a].items():
                    m.putpixel(xy, flat[z])
                bg = Image.new("RGBA", m.size, GRASS)
                bg.alpha_composite(m)
                bg.resize((m.width * 3, m.height * 3), Image.NEAREST).save(OUT / f"mask_{char}_{a}.png")
            continue
        zone_imgs = {a: zone_sheet(char, s, zones[a]) for a, s in base.items()}
        for a, z in zone_imgs.items():
            z.save(ROOT / "assets/skins" / f"zones_{char if char == 'player' else f'{char}_{a}'}.png", optimize=True)
        made = {}
        for name, ramps in variants():
            made[name] = {a: recolor(s, zone_imgs[a], ramps) for a, s in base.items()}
            if name == "base":
                continue
            folder = OUT / "sheets" / char
            folder.mkdir(parents=True, exist_ok=True)
            for a, s in made[name].items():
                s.save(folder / (f"{name}.png" if char == "player" else f"{name}_{a}.png"), optimize=True)
        contact(char, made).save(OUT / f"anteprima_{char}.png")
        frames = [contact(char, made, f).convert("RGB") for f in range(spec["cols"])]
        frames[0].save(OUT / f"anteprima_{char}.gif", save_all=True, append_images=frames[1:], duration=110, loop=0)
        print(char, len(made) - 1, "varianti")


if __name__ == "__main__":
    main()
