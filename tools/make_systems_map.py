"""Genera assets/maps/Sistemi_map.png e .json: la stanza della modalita' Sistemi.

Stanza grande quanto lo schermo (640x360, la camera non scorre) nello stile dei prati di
Freestyle e Letterale: prato chiaro fuori, prato scuro dentro, il bordo a scarpata di
Freestyle_map.png (ritagliato a "9 fette": angoli fissi, lati ripetuti) e una radura di
terra come il sentiero di Letterale_map.png sotto le equazioni, cosi' le formule nere si
leggono bene. La radura e' disegnata qui (bordo a gradini, contorno scuro, ciuffi d'erba)
con un seme fisso: rigenerando esce sempre uguale.

    python tools/make_systems_map.py
"""
import json
import random
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MAPS = ROOT / "assets" / "maps"

W, H = 640, 360
LIGHT = (83, 160, 59)       # prato fuori dalla stanza
GRASS = (80, 155, 102)      # prato dentro
DIRT = (157, 118, 88)       # terra (Letterale)
DIRT_DARK = (117, 83, 56)   # ombra della terra lungo il bordo e macchioline
OUTLINE = (22, 60, 43)      # contorno tra prato e terra
GRASS_DARK = (41, 102, 64)  # erba in ombra vicino al contorno, ciuffi

# pezzi di Freestyle_map.png (left, top, right, bottom). Il lato in alto (la scarpata)
# si ripete ogni 96 px, gli altri ogni 16 px; tra x 258 e 450 non ci sono ne' alberi ne' stagni
SRC = "Freestyle_map.png"
TL, TR = (130, 58, 162, 90), (448, 58, 480, 90)
BL, BR = (130, 380, 162, 412), (448, 380, 480, 412)
TOP = (258, 58, 354, 90)
BOTTOM = (300, 380, 316, 412)
LEFT, RIGHT = (130, 200, 162, 216), (448, 200, 480, 216)

BX, BY = 24, 14             # angolo in alto a sinistra dei pezzi (il bordo vero e' 7 px dentro)
BOX_W, BOX_H = 592, 340     # stanza visibile: x 31..608, y 21..330

# radura di terra: rettangolo dagli angoli smussati, bordo a gradini di 4 px
CLEAR = (116, 52, 524, 214)  # x0, y0, x1, y1 (a sinistra lascia posto al contatore)
STEP = 4
SEED = 7


def tile_x(img, src, box, x0, x1, y):
    """ripete box da x0 a x1 (l'ultimo pezzo tagliato)"""
    piece = src.crop(box)
    x = x0
    while x < x1:
        w = min(piece.width, x1 - x)
        img.paste(piece.crop((0, 0, w, piece.height)), (x, y))
        x += w


def tile_y(img, src, box, x, y0, y1):
    piece = src.crop(box)
    y = y0
    while y < y1:
        h = min(piece.height, y1 - y)
        img.paste(piece.crop((0, 0, piece.width, h)), (x, y))
        y += h


def clearing_mask(rng):
    """insieme dei pixel di terra: per ogni fascia di STEP px un rientro casuale dal bordo,
    piu' grande verso gli angoli (angoli smussati)"""
    x0, y0, x1, y1 = CLEAR
    mask = set()
    rows = list(range(y0, y1, STEP))
    n = len(rows)
    inset_l = inset_r = 0
    for k, y in enumerate(rows):
        corner = max(0, 4 - min(k, n - 1 - k)) * 6        # smussa i primi/ultimi 4 gradini
        inset_l = max(0, min(12, inset_l + rng.choice((-STEP, 0, 0, STEP))))
        inset_r = max(0, min(12, inset_r + rng.choice((-STEP, 0, 0, STEP))))
        left = x0 + corner + inset_l
        right = x1 - corner - inset_r
        for yy in range(y, min(y + STEP, y1)):
            for x in range(left, right):
                mask.add((x, yy))
    return mask


def draw_clearing(img, rng):
    px = img.load()
    mask = clearing_mask(rng)
    for (x, y) in mask:
        px[x, y] = DIRT
    near = lambda x, y: [(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
    # contorno scuro sul prato, erba in ombra appena fuori, ombra della terra appena dentro
    outline = {p for (x, y) in mask for p in near(x, y) if p not in mask}
    for (x, y) in outline:
        px[x, y] = OUTLINE
    for (x, y) in outline:
        for p in near(x, y):
            if p not in mask and p not in outline and rng.random() < 0.7:
                px[p] = GRASS_DARK
    for (x, y) in mask:
        if any(p in outline for p in near(x, y)) and rng.random() < 0.35:
            px[x, y] = DIRT_DARK
    # ciuffi d'erba sul bordo (una "v" di 3 px che sporge sulla terra)
    edge = sorted(p for p in outline if (p[0] + 1, p[1]) in mask or (p[0], p[1] + 1) in mask)
    for (x, y) in rng.sample(edge, 14):
        for (tx, ty) in ((x, y - 1), (x - 1, y - 2), (x + 1, y - 2)):
            if (tx, ty) not in mask:
                px[tx, ty] = OUTLINE
    # macchioline di terra scura (come in Letterale), lontane dal centro dove stanno le formule
    x0, y0, x1, y1 = CLEAR
    spots = 0
    while spots < 9:
        x, y = rng.randrange(x0 + 16, x1 - 20), rng.randrange(y0 + 12, y1 - 12)
        if abs(x - W // 2) < 150 and abs(y - 130) < 60:
            continue
        if all((x + dx, y + dy) in mask for dx in range(3) for dy in range(2)):
            for dx, dy in ((0, 0), (1, 0), (2, 0), (0, 1), (1, 1)):
                px[x + dx, y + dy] = DIRT_DARK
            spots += 1


def draw_tufts(img, rng, area, count):
    """ciuffi d'erba sparsi sul prato: due fili di 2 px"""
    px = img.load()
    x0, y0, x1, y1 = area
    placed = 0
    while placed < count:
        x, y = rng.randrange(x0, x1), rng.randrange(y0, y1)
        if any(px[x + dx, y + dy] != GRASS for dx in range(-2, 3) for dy in range(-3, 2)):
            continue
        for (tx, ty) in ((x - 1, y), (x - 1, y - 1), (x + 1, y), (x + 1, y - 1), (x, y)):
            px[tx, ty] = GRASS_DARK
        placed += 1


def main():
    rng = random.Random(SEED)
    src = Image.open(MAPS / SRC).convert("RGB")
    img = Image.new("RGB", (W, H), LIGHT)
    img.paste(GRASS, (BX + 16, BY + 24, BX + BOX_W - 16, BY + BOX_H - 24))

    # bordo a scarpata: lati ripetuti, poi gli angoli sopra
    tile_x(img, src, TOP, BX + 32, BX + BOX_W - 32, BY)
    tile_x(img, src, BOTTOM, BX + 32, BX + BOX_W - 32, BY + BOX_H - 32)
    tile_y(img, src, LEFT, BX, BY + 32, BY + BOX_H - 32)
    tile_y(img, src, RIGHT, BX + BOX_W - 32, BY + 32, BY + BOX_H - 32)
    img.paste(src.crop(TL), (BX, BY))
    img.paste(src.crop(TR), (BX + BOX_W - 32, BY))
    img.paste(src.crop(BL), (BX, BY + BOX_H - 32))
    img.paste(src.crop(BR), (BX + BOX_W - 32, BY + BOX_H - 32))
    # nell'angolo TR di Freestyle sporge il fondo di un cartello: via, sopra la scarpata e' prato
    img.paste(LIGHT, (BX + BOX_W - 32, BY, BX + BOX_W, BY + 6))

    draw_clearing(img, rng)
    draw_tufts(img, rng, (BX + 30, CLEAR[3] + 14, BX + BOX_W - 30, BY + BOX_H - 30), 22)
    img.save(MAPS / "Sistemi_map.png")

    # ostacoli: la scarpata in alto (con il varco per la porta, a sinistra: al centro in alto
    # c'e' il cronometro dell'HUD), i lati e il bordo in basso, come in Freestyle_map.json
    door_x, door_y = BX + 72, BY + 6
    top_h = 21
    obstacles = [
        {"x": BX, "y": BY, "width": door_x - BX, "height": top_h},
        {"x": door_x + 16, "y": BY, "width": BX + BOX_W - door_x - 16, "height": top_h},
        {"x": BX, "y": BY, "width": 22, "height": BOX_H},
        {"x": BX + BOX_W - 30, "y": BY, "width": 30, "height": BOX_H},
        {"x": BX, "y": BY + BOX_H - 32 + 22, "width": BOX_W, "height": 20},
    ]
    data = {
        "width": W,
        "height": H,
        "player": {"x": W // 2, "y": 280},
        "enemies": [{"x": W // 2, "y": (CLEAR[1] + CLEAR[3]) // 2}],   # centro del sistema
        "obstacles": obstacles,
        "water": [],
        "door": {"x": door_x, "y": door_y},
        "chest": None,
        "tutorial": None,
        "potions": [],
    }
    (MAPS / "Sistemi_map.json").write_text(json.dumps(data, indent=1), encoding="utf-8")
    print("ok", MAPS / "Sistemi_map.png")


if __name__ == "__main__":
    main()
