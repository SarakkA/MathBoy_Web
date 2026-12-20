"""Genera assets/maps/Geometria_map.png e .json: il piano cartesiano della modalita' Geometria.

Piano da -10 a 10, 40 px per unita' (800x800), col bordo a scarpata dei Sistemi messo in modo
che il prato calpestabile finisca esattamente a -10 e 10. Sul prato: macchie di terra e di
prato chiaro coi fiori, poi la griglia e gli assi, e sopra gli ostacoli (staccionate, alberi,
ceppi, rocce), lontani dal bordo, dagli assi e dalla partenza. I numeri li scrive la scena.
UNIT, MARGIN e SIZE devono essere gli stessi di src/scenes/GeometryScene.js.

    python tools/make_geometry_map.py
"""
import json
import random

from PIL import Image, ImageDraw

import make_systems_map as base
import terrain
import make_training_map as tr
from make_versus_map import SPRITE, OBJ, FEN, fence_image, solid_box, load

MAPS = base.MAPS
SIZE, UNIT, MARGIN = 10, 40, 80
PLANE = 2 * SIZE * UNIT
W = H = PLANE + 2 * MARGIN
O = W // 2                         # origine
A, B = MARGIN, MARGIN + PLANE      # bordi del piano
SEED = 31

# distanze dall'angolo dei pezzi al bordo disegnato: 12 px a sinistra e a destra, 21 in alto, 10 in basso
tr.BX, tr.BY = A - 12, A - 21
tr.BOX_W, tr.BOX_H = B + 12 - tr.BX, B + 10 - tr.BY

TREE = (OBJ, 0, 80, 48, 144)
BENCH = (OBJ, 160, 0, 192, 16)

# ostacoli: (tipo, x, y[, pali]) col centro in coordinate del piano
ITEMS = [
    ("fence_h", -6.0, 6.5, 4), ("fence_v", -3.0, 4.0, 4), ("bush", -6.6, 2.6), ("rock", -4.6, 7.2),
    ("fence_h", 3.4, 3.4, 5), ("fence_v", 6.8, 5.5, 4), ("tallbush", 3.0, 7.0), ("stump", 6.6, 1.8),
    ("fence_v", -6.8, -3.6, 4), ("fence_h", -3.2, -3.0, 4), ("tree", -3.6, -6.8), ("rock", -6.0, -6.8),
    ("fence_h", 5.8, -3.6, 5), ("fence_v", 2.6, -5.4, 4), ("bush", 6.4, -6.8), ("crate", 3.0, -2.0),
]
# macchie: (x0, y0, x1, y1) in coordinate del piano (y verso l'alto)
DIRT_PATCHES = [(1.6, 6.0, 5.4, 1.4), (-8.4, -1.6, -4.6, -6.2), (1.4, -6.6, 4.6, -9.0)]
LIGHT_PATCHES = [(-8.2, 8.6, -3.8, 4.8), (4.4, -1.4, 8.8, -5.4), (-4.8, -5.2, -1.4, -9.0), (6.0, 8.8, 9.0, 6.4)]

# fuori dal bordo, solo disegnati: (tipo, x, y) dell'angolo in alto a sinistra
OUTSIDE = [
    ("tree", 130, -6), ("bench", 190, 30), ("tallbush", 330, -2), ("stump", 430, 14), ("bush", 560, 10),
    ("tree", 690, -8), ("rock", 760, 34), ("bush", 850, 12),
    ("tallbush", 10, 60), ("rock", 24, 170), ("stump", 12, 250), ("tree", 2, 370), ("bush", 14, 520),
    ("crate", 22, 610), ("crate", 22, 626), ("tallbush", 8, 720), ("stump", 14, 850),
    ("tallbush", 920, 90), ("stump", 918, 220), ("bush", 920, 330), ("rock", 932, 440), ("tree", 911, 520),
    ("rock", 926, 690), ("tallbush", 918, 780), ("bush", 918, 900),
    ("bush", 100, 914), ("rock", 210, 926), ("stump", 320, 912), ("bench", 470, 918), ("tallbush", 600, 896),
    ("bush", 730, 910), ("rock", 830, 922),
]


def px_of(x, y):
    return round(O + x * UNIT), round(O - y * UNIT)


def draw_grid(img):
    """griglia (ogni 5 piu' marcata), assi con un filo d'ombra e le frecce"""
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for i in range(-SIZE + 1, SIZE):
        c = (255, 255, 255, 74 if i % 5 == 0 else 38)
        p = O + i * UNIT
        for line in ((p, A, p, B - 1), (A, p, B - 1, p)):
            band = Image.new("RGBA", img.size, (0, 0, 0, 0))
            ImageDraw.Draw(band).line(line, fill=c)
            layer.alpha_composite(band)
    d.rectangle((O + 1, A, O + 1, B - 1), fill=(20, 50, 35, 120))
    d.rectangle((A, O + 1, B - 1, O + 1), fill=(20, 50, 35, 120))
    axis = (245, 245, 235, 255)
    d.rectangle((O - 1, A, O, B - 1), fill=axis)
    d.rectangle((A, O - 1, B - 1, O), fill=axis)
    d.polygon([(B - 1, O), (B - 10, O - 5), (B - 10, O + 5)], fill=axis)
    d.polygon([(O, A), (O - 5, A + 9), (O + 5, A + 9)], fill=axis)
    for i in range(-SIZE + 1, SIZE):           # tacche
        p = O + i * UNIT
        d.rectangle((p, O - 3, p, O + 2), fill=axis)
        d.rectangle((O - 3, p, O + 2, p), fill=axis)
    img.alpha_composite(layer)


def main():
    rng = random.Random(SEED)
    src = Image.open(MAPS / base.SRC).convert("RGB")
    sheets = {OBJ: load(OBJ), FEN: load(FEN)}

    def sprite(kind, n=0):
        if kind.startswith("fence"):
            return fence_image(sheets[FEN], kind, n)
        name, *box = {**SPRITE, "tree": TREE, "bench": BENCH}[kind]
        return sheets[name].crop(tuple(box))

    img = Image.new("RGB", (W, H), base.LIGHT)
    img.paste(base.GRASS, (A, A, B, B))
    tr.draw_border(img, src)

    # --- macchie sul prato, poi ciuffi ---
    def to_px(rect):
        x0, y0 = px_of(rect[0], rect[1])
        x1, y1 = px_of(rect[2], rect[3])
        return x0, y0, x1, y1
    for r in DIRT_PATCHES:
        terrain.draw_patch(img, rng, to_px(r))
        terrain.draw_spots(img, rng, to_px(r), 4)
    for r in LIGHT_PATCHES:
        mask = terrain.draw_patch(img, rng, to_px(r), base.LIGHT, tr.LIGHT_SHADE)
        tr.sprinkle(img, rng, mask, 16, [], tr.flower)
    terrain.draw_plants(img, rng, (A + 12, A + 12, B - 12, B - 12), 34)
    base.draw_tufts(img, rng, (A + 12, A + 12, B - 12, B - 12), 70)
    for _ in range(26):                        # sassolini e fiori sparsi sul prato scuro
        x, y = rng.randrange(A + 14, B - 14), rng.randrange(A + 14, B - 14)
        if all(img.getpixel((x + dx, y + dy)) == base.GRASS for dx in (-3, 0, 3) for dy in (-3, 0, 3)):
            rng.choice((tr.flower, tr.spot(tr.PEBBLE, ((0, 0), (1, 0), (0, 1)))))(img.load(), x, y)

    rgba = img.convert("RGBA")
    draw_grid(rgba)

    # --- fuori dal bordo ---
    for kind, x, y in sorted(OUTSIDE, key=lambda it: it[2]):
        im = sprite(kind)
        big = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        big.paste(im, (x, y))
        rgba.alpha_composite(big)

    # --- bordo e ostacoli ---
    t = 40
    obstacles = [
        {"x": A - t, "y": A - t, "width": PLANE + 2 * t, "height": t},
        {"x": A - t, "y": B, "width": PLANE + 2 * t, "height": t},
        {"x": A - t, "y": A, "width": t, "height": PLANE},
        {"x": B, "y": A, "width": t, "height": PLANE},
    ]
    placed = []
    for kind, x, y, *n in ITEMS:
        im = sprite(kind, *n)
        cx, cy = px_of(x, y)
        placed.append((im, cx - im.width // 2, cy - im.height // 2, kind))
    solids = []
    for im, x, y, kind in sorted(placed, key=lambda it: it[2] + it[0].height):
        rgba.alpha_composite(im, (x, y))
        l, tt, r, b = solid_box(im)
        o = {"x": x + l, "y": y + tt, "width": r - l, "height": b - tt}
        # mai addosso a bordo (2 unita'), assi (numeri compresi) o partenza
        assert o["x"] > A + 2 * UNIT and o["x"] + o["width"] < B - 2 * UNIT, kind
        assert o["y"] > A + 2 * UNIT and o["y"] + o["height"] < B - 2 * UNIT, kind
        assert o["x"] > O + 10 or o["x"] + o["width"] < O - 24, f"{kind} sull'asse y"
        assert o["y"] > O + 22 or o["y"] + o["height"] < O - 10, f"{kind} sull'asse x"
        solids.append(o)
    rgba.convert("RGB").save(MAPS / "Geometria_map.png")

    data = {
        "width": W, "height": H,
        "player": {"x": O + UNIT // 2, "y": O + UNIT // 2},
        "enemies": [], "obstacles": obstacles + solids, "water": [],
        "door": None, "chest": None, "tutorial": None, "potions": [],
    }
    (MAPS / "Geometria_map.json").write_text(json.dumps(data, indent=1), encoding="utf-8")
    print("ok", MAPS / "Geometria_map.png", len(solids), "ostacoli")


if __name__ == "__main__":
    main()
