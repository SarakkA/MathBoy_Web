"""Genera assets/maps/versus_map.png e .json: l'arena fissa del Versus online (1v1).

Piccola come la stanza dei Sistemi (640x360, la camera non scorre) e con lo stesso
stile: prato, bordo a scarpata di Freestyle, radura di terra al centro (le funzioni
sono quelle di make_systems_map.py). In piu' ci sono ostacoli dietro cui ripararsi
dai colpi: cespugli, staccionate, ceppi, rocce e casse, disposti in modo simmetrico
rispetto al centro (rotazione di 180 gradi), cosi' nessuno dei due spawn e' avvantaggiato.

Gli ostacoli sono disegnati nell'immagine e finiscono in "obstacles", che fermano
player e proiettili. Il server non legge questo json: la stessa lista va copiata in
MathBoy2/src/network/maps.py (arena "versus_map"), e lo script la stampa gia' pronta.

Gli sprite vengono dai tileset del gioco desktop, copiati in tools/sprites/
(objects.png e fences.png, tile 16x16). Il seme e' fisso: rigenerando esce sempre uguale.

    python tools/make_versus_map.py
"""
import json
import random
from pathlib import Path

from PIL import Image

import make_systems_map as base
import terrain

ROOT = Path(__file__).resolve().parent.parent
MAPS = ROOT / "assets" / "maps"
SPRITES = Path(__file__).resolve().parent / "sprites"

W, H = base.W, base.H           # 640x360, come i Sistemi
BX, BY = base.BX, base.BY
BOX_W, BOX_H = base.BOX_W, base.BOX_H
SEED = 11

# radura di terra al centro, dove passa la maggior parte degli scontri
CLEAR = (150, 92, 482, 288)

# centro della simmetria: ogni ostacolo della prima meta' ha il gemello ruotato di 180
CX2, CY2 = 632, 380             # (cx * 2, cy * 2) con il centro in (316, 190)

# sprite: (file, left, top, right, bottom)
OBJ = "objects.png"
FEN = "fences.png"
SPRITE = {
    "bush":     (OBJ, 96, 112, 128, 144),
    "tallbush": (OBJ, 128, 96, 160, 144),
    "stump":    (OBJ, 160, 112, 192, 144),
    "rock":     (OBJ, 0, 16, 16, 32),
    "crate":    (OBJ, 80, 0, 96, 16),
}
# staccionate (fences.png, autotile 4x4): orizzontale = riga 3, verticale = colonna 0
FENCE_H = {"left": (16, 48), "mid": (32, 48), "right": (48, 48)}
FENCE_V = {"top": (0, 0), "mid": (0, 16), "bottom": (0, 32)}

# prima meta' degli ostacoli: (tipo, x, y) dell'angolo in alto a sinistra.
# fence_h / fence_v hanno anche il numero di pali
HALF = [
    ("bush", 120, 62),
    ("stump", 236, 50),
    ("tallbush", 394, 52),
    ("fence_v", 196, 132, 4),
    ("rock", 92, 196),
    ("crate", 64, 128),
    ("crate", 80, 128),
    ("bush", 262, 238),
]
# ostacoli unici, gia' simmetrici da soli: la staccionata al centro
CENTER = [
    ("fence_h", 284, 182, 4),
]

SPAWNS = [(86, 306), (546, 74), (86, 74), (546, 306), (316, 112), (316, 268)]
CHEST_POINTS = [(316, 132), (316, 248), (158, 190), (474, 190),
                (196, 304), (436, 76), (120, 250), (512, 130)]


def load(name):
    return Image.open(SPRITES / name).convert("RGBA")


def fence_image(sheet, kind, n):
    """staccionata di n pali: orizzontale (16n x 16) o verticale (16 x 16n)"""
    if kind == "fence_h":
        img = Image.new("RGBA", (16 * n, 16), (0, 0, 0, 0))
        for i in range(n):
            part = "left" if i == 0 else "right" if i == n - 1 else "mid"
            sx, sy = FENCE_H[part]
            img.alpha_composite(sheet.crop((sx, sy, sx + 16, sy + 16)), (16 * i, 0))
    else:
        img = Image.new("RGBA", (16, 16 * n), (0, 0, 0, 0))
        for i in range(n):
            part = "top" if i == 0 else "bottom" if i == n - 1 else "mid"
            sx, sy = FENCE_V[part]
            img.alpha_composite(sheet.crop((sx, sy, sx + 16, sy + 16)), (0, 16 * i))
    return img


def solid_box(img):
    """rettangolo dei pixel pieni (alpha 255): l'ombra semitrasparente non blocca"""
    mask = img.getchannel("A").point(lambda a: 255 if a == 255 else 0)
    return mask.getbbox()


def mirrored(item, w, h):
    kind, x, y, *rest = item
    return (kind, CX2 - x - w, CY2 - y - h, *rest)


def rect_hit(r, rects):
    x, y, w, h = r
    return any(x < o["x"] + o["width"] and x + w > o["x"] and y < o["y"] + o["height"] and y + h > o["y"]
               for o in rects)


def main():
    rng = random.Random(SEED)
    src = Image.open(MAPS / base.SRC).convert("RGB")
    sheets = {OBJ: load(OBJ), FEN: load(FEN)}

    # --- fondo: prato, scarpata e radura come i Sistemi ---
    img = Image.new("RGB", (W, H), base.LIGHT)
    img.paste(base.GRASS, (BX + 16, BY + 24, BX + BOX_W - 16, BY + BOX_H - 24))
    base.tile_x(img, src, base.TOP, BX + 32, BX + BOX_W - 32, BY)
    base.tile_x(img, src, base.BOTTOM, BX + 32, BX + BOX_W - 32, BY + BOX_H - 32)
    base.tile_y(img, src, base.LEFT, BX, BY + 32, BY + BOX_H - 32)
    base.tile_y(img, src, base.RIGHT, BX + BOX_W - 32, BY + 32, BY + BOX_H - 32)
    img.paste(src.crop(base.TL), (BX, BY))
    img.paste(src.crop(base.TR), (BX + BOX_W - 32, BY))
    img.paste(src.crop(base.BL), (BX, BY + BOX_H - 32))
    img.paste(src.crop(base.BR), (BX + BOX_W - 32, BY + BOX_H - 32))
    img.paste(base.LIGHT, (BX + BOX_W - 32, BY, BX + BOX_W, BY + 6))
    terrain.draw_patch(img, rng, CLEAR)
    terrain.draw_spots(img, rng, CLEAR, 6)
    terrain.draw_plants(img, rng, (BX + 30, BY + 40, BX + BOX_W - 30, BY + BOX_H - 30), 8)
    base.draw_tufts(img, rng, (BX + 30, BY + 40, BX + BOX_W - 30, CLEAR[1] - 8), 10)
    base.draw_tufts(img, rng, (BX + 30, CLEAR[3] + 10, BX + BOX_W - 30, BY + BOX_H - 30), 10)

    # --- bordo: scarpata in alto (tutta chiusa, niente porta), lati e fondo ---
    obstacles = [
        {"x": BX, "y": BY, "width": BOX_W, "height": 21},
        {"x": BX, "y": BY, "width": 22, "height": BOX_H},
        {"x": BX + BOX_W - 30, "y": BY, "width": 30, "height": BOX_H},
        {"x": BX, "y": BY + BOX_H - 32 + 22, "width": BOX_W, "height": 20},
    ]

    # --- ostacoli: ognuno con il gemello ruotato, poi quelli del centro ---
    items = []
    for item in HALF:
        sprite = sprite_image(sheets, item)
        items.append((item, sprite))
        # solo la posizione e' ruotata: lo sprite resta dritto (tronchi in basso)
        items.append((mirrored(item, *sprite.size), sprite))
    for item in CENTER:
        items.append((item, sprite_image(sheets, item)))

    rgba = img.convert("RGBA")
    # dall'alto in basso: chi sta piu' in basso copre chi sta sopra
    for item, sprite in sorted(items, key=lambda it: it[0][2] + it[1].height):
        _, x, y, *_ = item
        rgba.alpha_composite(sprite, (x, y))
        l, t, r, b = solid_box(sprite)
        obstacles.append({"x": x + l, "y": y + t, "width": r - l, "height": b - t})
    rgba.convert("RGB").save(MAPS / "versus_map.png")

    # --- controlli: spawn e forzieri liberi (stessi box del server) ---
    for (x, y) in SPAWNS:
        assert not rect_hit((x - 20, y - 20, 40, 40), obstacles), f"spawn {x},{y} in un ostacolo"
    for (x, y) in CHEST_POINTS:
        assert not rect_hit((x - 10, y - 10, 20, 20), obstacles), f"forziere {x},{y} in un ostacolo"

    data = {
        "width": W,
        "height": H,
        "player": {"x": SPAWNS[0][0], "y": SPAWNS[0][1]},
        "enemies": [],
        "obstacles": obstacles,
        "water": [],
        "door": None,
        "chest": None,
        "tutorial": None,
        "potions": [],
    }
    (MAPS / "versus_map.json").write_text(json.dumps(data, indent=1), encoding="utf-8")

    fmt = lambda v: f"{v:g}"
    walls = ";".join(f"{fmt(o['x'])},{fmt(o['y'])},{fmt(o['width'])},{fmt(o['height'])}" for o in obstacles)
    print("ok", MAPS / "versus_map.png")
    print("\n--- per MathBoy2/src/network/maps.py ---")
    print(f'walls="{walls}"')
    print(f"spawns={SPAWNS}")
    print(f"chest_points={CHEST_POINTS}")


def sprite_image(sheets, item):
    kind, *_rest = item
    if kind in ("fence_h", "fence_v"):
        return fence_image(sheets[FEN], kind, item[3])
    name, l, t, r, b = SPRITE[kind]
    return sheets[name].crop((l, t, r, b))


if __name__ == "__main__":
    main()
