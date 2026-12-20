"""Macchie di terreno con le tile vere del gioco (tools/sprites/plains.png e decor.png, gli stessi
tileset delle mappe di Tiled del Mondo Z).

Una macchia e' un insieme di VERTICI di una griglia da 16 px: ogni tile guarda i suoi quattro
angoli e sceglie il pezzo giusto (lato, angolo, rientranza), come i "wang set" di Tiled.
Il tileset ha solo terra su prato scuro: sabbia e prato chiaro sono le stesse tile ricolorate.
"""
from pathlib import Path

from PIL import Image

SPRITES = Path(__file__).resolve().parent / "sprites"
T = 16
DIRT, DIRT_DARK = (157, 118, 88), (117, 83, 56)
DIRT_DEEP = (80, 54, 37)            # pochi pixel negli angoli in ombra
GRASS = (80, 155, 102)
# angoli di terra (alto-sx, alto-dx, basso-dx, basso-sx) -> tile di plains.png (6 colonne).
# Le due diagonali nel tileset non ci sono
WANG = {
    (0, 0, 1, 0): 1, (0, 0, 1, 1): 2, (0, 0, 0, 1): 3,
    (0, 1, 1, 0): 7, (1, 1, 1, 1): 8, (1, 0, 0, 1): 9,
    (0, 1, 0, 0): 13, (1, 1, 0, 0): 14, (1, 0, 0, 0): 15,
    (1, 1, 0, 1): 4, (1, 1, 1, 0): 5, (1, 0, 1, 1): 10, (0, 1, 1, 1): 11,
}
PLANTS = (0, 1, 2, 3)              # decor.png (4 colonne): cespuglietti su prato scuro
SPOTS = (16, 17, 18, 19)           # chiazze di terra, trasparenti
REACH = 11                         # px che la terra disegnata sporge oltre i vertici


def _sheet(name):
    return Image.open(SPRITES / name).convert("RGBA")


def _tile(sheet, i):
    cols = sheet.width // T
    x, y = i % cols * T, i // cols * T
    return sheet.crop((x, y, x + T, y + T))


def _recolor(img, fill, shade):
    swap = {DIRT: fill, DIRT_DARK: shade}
    if fill != DIRT:
        swap[DIRT_DEEP] = tuple(int(c * 0.75) for c in shade)
    out = img.copy()
    out.putdata([(*swap.get(p[:3], p[:3]), p[3]) for p in img.getdata()])
    return out


def blob(rng, cols, rows, corner=2, wobble=1):
    """vertici di una macchia cols x rows: angoli smussati a scalini e lati che rientrano ogni tanto"""
    verts = set()
    left = right = 0
    for j in range(rows):
        if j % 2 == 0:             # un rientro dura almeno due righe
            left, right = rng.randint(0, wobble), rng.randint(0, wobble)
        c = max(0, corner - min(j, rows - 1 - j))
        verts |= {(i, j) for i in range(max(c, left), cols - max(c, right))}
    return verts


def draw_patch(img, rng, rect, fill=DIRT, shade=DIRT_DARK, corner=2, wobble=1):
    """macchia dentro rect (x0, y0, x1, y1), centrata. Ritorna i pixel del terreno nuovo"""
    x0, y0, x1, y1 = rect
    cols = (x1 - x0 - 2 * REACH) // T + 1
    rows = (y1 - y0 - 2 * REACH) // T + 1
    ox = x0 + (x1 - x0 - (cols - 1) * T) // 2
    oy = y0 + (y1 - y0 - (rows - 1) * T) // 2
    verts = blob(rng, cols, rows, corner, wobble)
    sheet = _recolor(_sheet("plains.png"), fill, shade)
    mask = set()
    for j in range(-1, rows):
        for i in range(-1, cols):
            key = tuple(int(v in verts) for v in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)))
            if key == (0, 0, 0, 0):
                continue
            tile = _tile(sheet, WANG[key])      # KeyError = diagonale: macchia da cambiare
            x, y = ox + i * T, oy + j * T
            img.paste(tile.convert("RGB"), (x, y))
            px = tile.load()
            mask |= {(x + a, y + b) for a in range(T) for b in range(T) if px[a, b][:3] == fill}
    return mask


def _scatter(img, rng, tiles, area, count, ground, avoid, tint=None):
    """count tile in area, solo dove sotto c'e' tutto e solo il colore ground; avoid: (x, y,
    mezza larghezza, mezza altezza) da lasciare liberi (li' stanno le formule)"""
    sheet = _sheet("decor.png")
    if tint:
        sheet = _recolor(sheet, DIRT, tint)
    x0, y0, x1, y1 = area
    placed = 0
    for _ in range(count * 60):
        if placed == count:
            return
        x, y = rng.randrange(x0, x1 - T), rng.randrange(y0, y1 - T)
        if any(abs(x + 8 - ax) < aw + 8 and abs(y + 8 - ay) < ah + 8 for (ax, ay, aw, ah) in avoid):
            continue
        if img.crop((x, y, x + T, y + T)).getcolors(1) != [(T * T, ground)]:
            continue
        tile = _tile(sheet, rng.choice(tiles))
        img.paste(tile.convert("RGB"), (x, y), tile)
        placed += 1


def draw_plants(img, rng, area, count, avoid=()):
    """cespuglietti sul prato scuro"""
    _scatter(img, rng, PLANTS, area, count, GRASS, avoid)


def draw_spots(img, rng, area, count, ground=DIRT, shade=DIRT_DARK, avoid=()):
    """chiazze scure sulla terra (o sulla sabbia)"""
    _scatter(img, rng, SPOTS, area, count, ground, avoid, shade)
