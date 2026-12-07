"""Genera assets/maps/Training_map.png e .json: la mappa della modalita' Allenamento.

Una stanza piu' grande dello schermo (960x704, la camera segue il player) con lo stesso bordo a
scarpata dei Sistemi e la porta d'uscita in alto al centro. Due corridoi d'erba a croce la
dividono in quattro zone, ognuna col suo "tema" e i suoi divisori:

    alto a sinistra   EQUAZIONI     prato chiaro, siepi rialzate (ZX_1.png) e fiori
    alto a destra     NUMERI        terra battuta (come la radura dei Sistemi), staccionate
    basso a sinistra  SISTEMI 2x2   cortile di sabbia, muretti di pietra (EQ_1.png) e rocce
    basso a destra    SISTEMI 3x3   stagno (Freestyle_map.png): il sistema galleggia sull'acqua

Al centro, dove si incrociano i corridoi, una piazzetta di terra: li' si parte.
La scena (src/scenes/TrainingScene.js) legge le zone e i punti dei nemici dal json.

Tutti i pezzi sono ritagliati dalle mappe del gioco (assets/maps) e dai tileset in
tools/sprites. Il seme e' fisso: rigenerando esce sempre uguale.

    python tools/make_training_map.py
"""
import json
import random
from pathlib import Path

from PIL import Image

import make_systems_map as base
from make_mirror_map import draw_pool, P_INSET
from make_versus_map import SPRITE, OBJ, FEN, fence_image, solid_box, load

ROOT = Path(__file__).resolve().parent.parent
MAPS = ROOT / "assets" / "maps"

W, H = 960, 704
BX, BY = 24, 14
BOX_W, BOX_H = W - 48, H - 20     # stanza visibile: x 31..928, y 21..690
SEED = 23

# colori
LIGHT = base.LIGHT                 # prato chiaro (fuori dalla stanza e zona equazioni)
GRASS = base.GRASS                 # prato scuro dei corridoi
GRASS_DARK = base.GRASS_DARK
OUTLINE = base.OUTLINE
LIGHT_SHADE = (52, 123, 44)        # ombra del prato chiaro (quella delle siepi di ZX_1)
DIRT, DIRT_DARK = base.DIRT, base.DIRT_DARK
SAND = (214, 186, 132)
SAND_DARK = (184, 152, 104)
PEBBLE = (143, 154, 176)           # sassolini (i grigi delle rocce di EQ_1)
FLOWERS = [((236, 236, 236), (240, 206, 74)), ((232, 120, 150), (250, 226, 120)), ((250, 214, 84), (214, 120, 40))]

# zona calpestabile: x 46..906, y 35..688. Centro e corridoi
CX, CY = 476, 362
HALL = 40                          # meta' larghezza dei corridoi
DOOR = (CX - 8, BY + 6)

ZONES = {
    "eq":   (46, 35, CX - HALL, CY - HALL),
    "num":  (CX + HALL, 35, 906, CY - HALL),
    "sys2": (46, CY + HALL, CX - HALL, 688),
    "sys3": (CX + HALL, CY + HALL, 906, 688),
}

# pezzi delle mappe (left, top, right, bottom)
HEDGE_SRC = "ZX_1.png"             # siepe rialzata: testa, pezzo da 16 px ripetuto, coda
HEDGE_L, HEDGE_M, HEDGE_R = (209, 258, 233, 304), (233, 258, 249, 304), (345, 258, 368, 304)
BAR_SRC = "EQ_1.png"               # muretto di pietra isolato (il "T" di EQ_1)
BAR_L, BAR_M, BAR_R = (176, 121, 192, 145), (192, 121, 208, 145), (336, 121, 352, 145)

# stagno della zona 3x3
POOL = (584, 452, 270, 186)        # x, y, w, h

# punti dei nemici (centri)
SPAWNS = {
    "num": [(600, 96), (722, 80), (842, 104), (640, 206), (790, 214)],
    "eq": [(150, 104), (330, 96), (240, 186)],
    "sys2": [(242, 500), (242, 604)],
    "sys3": [(POOL[0] + POOL[2] // 2, POOL[1] + POOL[3] // 2)],
}


def patch_mask(rng, rect, wobble=12, corner_steps=4, corner=6, step=4):
    """macchia dal bordo a gradini (come la radura dei Sistemi) dentro rect"""
    x0, y0, x1, y1 = rect
    mask = set()
    rows = list(range(y0, y1, step))
    n = len(rows)
    il = ir = 0
    for k, y in enumerate(rows):
        c = max(0, corner_steps - min(k, n - 1 - k)) * corner
        il = max(0, min(wobble, il + rng.choice((-step, 0, 0, step))))
        ir = max(0, min(wobble, ir + rng.choice((-step, 0, 0, step))))
        for yy in range(y, min(y + step, y1)):
            for x in range(x0 + c + il, x1 - c - ir):
                mask.add((x, yy))
    return mask


def draw_patch(img, rng, mask, fill, shade, outer=GRASS_DARK, tufts=10):
    """riempie la macchia: contorno scuro, erba in ombra appena fuori, ombra appena dentro,
    ciuffi che sporgono dal bordo"""
    px = img.load()
    for p in mask:
        px[p] = fill
    near = lambda x, y: [(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
    outline = {p for (x, y) in mask for p in near(x, y) if p not in mask}
    for p in outline:
        px[p] = OUTLINE
    for (x, y) in outline:
        for p in near(x, y):
            if p not in mask and p not in outline and rng.random() < 0.7:
                px[p] = outer
    for (x, y) in mask:
        if any(p in outline for p in near(x, y)) and rng.random() < 0.35:
            px[x, y] = shade
    edge = sorted(p for p in outline if (p[0] + 1, p[1]) in mask or (p[0], p[1] + 1) in mask)
    for (x, y) in rng.sample(edge, min(tufts, len(edge))):
        for (tx, ty) in ((x, y - 1), (x - 1, y - 2), (x + 1, y - 2)):
            if (tx, ty) not in mask:
                px[tx, ty] = OUTLINE


def sprinkle(img, rng, mask, count, avoid, paint):
    """count decorazioni dentro la macchia, lontane dai punti avoid (dove stanno i nemici)"""
    pts = sorted(mask)
    placed = 0
    for _ in range(count * 200):
        if placed >= count:
            break
        x, y = rng.choice(pts)
        if any(abs(x - ax) < aw and abs(y - ay) < ah for (ax, ay, aw, ah) in avoid):
            continue
        if not all((x + dx, y + dy) in mask for dx in (-3, 3) for dy in (-3, 3)):
            continue
        paint(img.load(), x, y)
        placed += 1


def spot(color, shape=((0, 0), (1, 0), (2, 0), (0, 1), (1, 1))):
    def paint(px, x, y):
        for dx, dy in shape:
            px[x + dx, y + dy] = color
    return paint


def flower(px, x, y, rng=random.Random(5)):
    petal, middle = rng.choice(FLOWERS)
    for dx, dy in ((0, -1), (-1, 0), (1, 0), (0, 1)):
        px[x + dx, y + dy] = petal
    px[x, y] = middle
    px[x, y + 2] = LIGHT_SHADE


def strip(src, left, mid, right, n, key):
    """pezzo ripetuto: testa + n pezzi centrali + coda; i pixel del colore key diventano
    trasparenti (lo sfondo della mappa da cui vengono)"""
    l, m, r = (src.crop(b) for b in (left, mid, right))
    img = Image.new("RGBA", (l.width + n * m.width + r.width, l.height), (0, 0, 0, 0))
    img.paste(l, (0, 0))
    for i in range(n):
        img.paste(m, (l.width + i * m.width, 0))
    img.paste(r, (l.width + n * m.width, 0))
    data = [(0, 0, 0, 0) if p[:3] == key else p for p in img.getdata()]
    img.putdata(data)
    return img


def draw_border(img, src):
    """bordo a scarpata come i Sistemi, su una stanza piu' grande"""
    base.tile_x(img, src, base.TOP, BX + 32, BX + BOX_W - 32, BY)
    base.tile_x(img, src, base.BOTTOM, BX + 32, BX + BOX_W - 32, BY + BOX_H - 32)
    base.tile_y(img, src, base.LEFT, BX, BY + 32, BY + BOX_H - 32)
    base.tile_y(img, src, base.RIGHT, BX + BOX_W - 32, BY + 32, BY + BOX_H - 32)
    img.paste(src.crop(base.TL), (BX, BY))
    img.paste(src.crop(base.TR), (BX + BOX_W - 32, BY))
    img.paste(src.crop(base.BL), (BX, BY + BOX_H - 32))
    img.paste(src.crop(base.BR), (BX + BOX_W - 32, BY + BOX_H - 32))
    img.paste(LIGHT, (BX + BOX_W - 32, BY, BX + BOX_W, BY + 6))


def main():
    rng = random.Random(SEED)
    src = Image.open(MAPS / base.SRC).convert("RGB")
    hedge_src = Image.open(MAPS / HEDGE_SRC).convert("RGB")
    bar_src = Image.open(MAPS / BAR_SRC).convert("RGB")
    sheets = {OBJ: load(OBJ), FEN: load(FEN)}

    img = Image.new("RGB", (W, H), LIGHT)
    img.paste(GRASS, (BX + 16, BY + 24, BX + BOX_W - 16, BY + BOX_H - 24))
    draw_border(img, src)

    # nemici: le decorazioni stanno alla larga (x, y, mezza larghezza, mezza altezza)
    avoid = ([(x, y, 30, 16) for (x, y) in SPAWNS["num"]] + [(x, y, 64, 18) for (x, y) in SPAWNS["eq"]]
             + [(x, y, 110, 40) for (x, y) in SPAWNS["sys2"]])

    # --- le quattro zone ---
    eq_mask = patch_mask(rng, (58, 46, CX - HALL - 10, CY - HALL - 8))
    draw_patch(img, rng, eq_mask, LIGHT, LIGHT_SHADE, tufts=16)
    sprinkle(img, rng, eq_mask, 46, avoid, flower)

    num_mask = patch_mask(rng, (CX + HALL + 10, 46, 896, CY - HALL - 8))
    draw_patch(img, rng, num_mask, DIRT, DIRT_DARK, tufts=14)
    sprinkle(img, rng, num_mask, 14, avoid, spot(DIRT_DARK))

    sand_mask = patch_mask(rng, (58, CY + HALL + 10, CX - HALL - 10, 662))
    draw_patch(img, rng, sand_mask, SAND, SAND_DARK, tufts=12)
    sprinkle(img, rng, sand_mask, 16, avoid, spot(SAND_DARK))
    sprinkle(img, rng, sand_mask, 10, avoid, spot(PEBBLE, ((0, 0), (1, 0), (0, 1))))

    # piazzetta di terra all'incrocio dei corridoi
    hub = patch_mask(rng, (CX - 38, CY - 32, CX + 38, CY + 32), wobble=4, corner_steps=4, corner=4)
    draw_patch(img, rng, hub, DIRT, DIRT_DARK, tufts=6)

    # stagno dei sistemi 3x3
    px_, py_, pw, ph = POOL
    draw_pool(img, src, px_, py_, pw, ph)

    # ciuffi d'erba sui corridoi e attorno allo stagno (draw_tufts li mette solo sul prato scuro)
    base.draw_tufts(img, rng, (BX + 30, BY + 40, BX + BOX_W - 30, BY + BOX_H - 30), 70)

    # --- ostacoli: bordo (con il varco della porta) ---
    door_x, door_y = DOOR
    obstacles = [
        {"x": BX, "y": BY, "width": door_x - BX, "height": 21},
        {"x": door_x + 16, "y": BY, "width": BX + BOX_W - door_x - 16, "height": 21},
        {"x": BX, "y": BY, "width": 22, "height": BOX_H},
        {"x": BX + BOX_W - 30, "y": BY, "width": 30, "height": BOX_H},
        {"x": BX, "y": BY + BOX_H - 32 + 22, "width": BOX_W, "height": 20},
    ]

    # --- divisori e decorazioni: (immagine, x, y) ---
    hedge = lambda n: strip(hedge_src, HEDGE_L, HEDGE_M, HEDGE_R, n, LIGHT)
    bar = lambda n: strip(bar_src, BAR_L, BAR_M, BAR_R, n, DIRT)
    sprite = lambda k: sheets[SPRITE[k][0]].crop(SPRITE[k][1:])
    items = [
        # equazioni: due siepi rialzate in basso, con il passaggio in mezzo; alberelli negli angoli
        (hedge(5), 78, 250),
        (hedge(5), 286, 250),
        (sprite("tallbush"), 62, 40),
        (sprite("tallbush"), 384, 40),
        # numeri: staccionata in basso e a sinistra, con i varchi verso il centro
        (fence_image(sheets[FEN], "fence_h", 8), 552, 290),
        (fence_image(sheets[FEN], "fence_h", 8), 762, 290),
        (fence_image(sheets[FEN], "fence_v", 4), 536, 64),
        (sprite("crate"), 860, 52),
        (sprite("crate"), 876, 52),
        (sprite("stump"), 858, 230),
        # sistemi 2x2: muretti di pietra in alto e rocce sul lato verso lo stagno
        (bar(6), 70, 414),
        (bar(6), 268, 414),
        (sprite("rock"), 412, 452),
        (sprite("rock"), 412, 470),
        (sprite("rock"), 414, 618),
        (sprite("rock"), 400, 636),
        (bar(1), 72, 628),                 # rovine: un pezzo di muretto e un sasso
        (sprite("rock"), 124, 640),
        # sistemi 3x3: staccionata sopra lo stagno, cespugli negli angoli
        (fence_image(sheets[FEN], "fence_h", 5), 560, 410),
        (fence_image(sheets[FEN], "fence_h", 5), 800, 410),
        (sprite("bush"), 524, 644),
        (sprite("bush"), 868, 644),
    ]
    rgba = img.convert("RGBA")
    for im, x, y in sorted(items, key=lambda it: it[2] + it[0].height):
        rgba.alpha_composite(im, (x, y))
        l, t, r, b = solid_box(im) or im.getbbox()
        obstacles.append({"x": x + l, "y": y + t, "width": r - l, "height": b - t})
    rgba.convert("RGB").save(MAPS / "Training_map.png")

    # l'acqua ferma il player, non i proiettili
    water = [{"x": px_ + P_INSET, "y": py_ + P_INSET, "width": pw - 2 * P_INSET, "height": ph - 2 * P_INSET}]

    # --- controlli: i nemici non stanno dentro gli ostacoli, la partenza e' libera ---
    def hit(x, y, w, h):
        return any(x < o["x"] + o["width"] and x + w > o["x"] and y < o["y"] + o["height"] and y + h > o["y"]
                   for o in obstacles)
    for kind, pts in SPAWNS.items():
        for (x, y) in pts:
            assert not hit(x - 8, y - 8, 16, 16), f"{kind} {x},{y} in un ostacolo"
    assert not hit(CX - 12, CY - 12, 24, 24), "partenza in un ostacolo"

    data = {
        "width": W,
        "height": H,
        "player": {"x": CX, "y": CY},
        "door": {"x": door_x, "y": door_y},
        "zones": [{"id": k, "x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0} for k, (x0, y0, x1, y1) in ZONES.items()],
        "spawns": {k: [{"x": x, "y": y} for (x, y) in pts] for k, pts in SPAWNS.items()},
        "enemies": [],
        "obstacles": obstacles,
        "water": water,
        "chest": None,
        "tutorial": None,
        "potions": [],
    }
    (MAPS / "Training_map.json").write_text(json.dumps(data, indent=1), encoding="utf-8")
    print("ok", MAPS / "Training_map.png")


if __name__ == "__main__":
    main()
