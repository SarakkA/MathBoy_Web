"""Genera assets/maps/Potenze_map.png e .json: la mappa di Potenze e radici (difendi la torre).

Una schermata (640x360): un sentiero di terra a serpentina che entra da sinistra e finisce
davanti alla porta di una torre di pietra. Attorno prato, alberi e rocce, lontani dal sentiero.
I punti del sentiero finiscono nel json ("path"): la scena ci fa camminare gli scheletri.

    python tools/make_powers_map.py
"""
import json
import random

from PIL import Image

import make_systems_map as base
import make_training_map as tr
import terrain
from make_versus_map import SPRITE, OBJ, FEN, fence_image, solid_box, load

MAPS = base.MAPS
W, H = 640, 360
T = terrain.T
OY = 8                             # la griglia dei vertici e' spostata di mezza tile in basso
SEED = 12
HALF = 1                           # vertici ai lati del centro: terra larga 32 px piu' il bordo

# centro del sentiero: x multipli di 16, y multipli di 16 piu' 8
PATH = [(-48, 72), (496, 72), (496, 152), (96, 152), (96, 232), (496, 232), (496, 328), (272, 328)]
BUMPS = 9                          # slarghi, per non farlo sembrare tirato col righello

TREE = (OBJ, 0, 80, 48, 144)
SIGN = (OBJ, 0, 0, 16, 16)
# (tipo, x, y[, pali]) dell'angolo in alto a sinistra
ITEMS = [
    ("tree", 4, 120), ("tallbush", 24, 196), ("stump", 30, 264), ("bush", 60, 300), ("rock", 112, 290),
    ("fence_h", 150, 282, 5), ("crate", 222, 318), ("crate", 222, 302),
    ("tree", 540, 30), ("tallbush", 540, 120), ("rock", 536, 190), ("bush", 536, 226), ("stump", 400, 272),
    ("rock", 352, 280), ("sign", 14, 30),
]
TOWER_X, TOWER_BOTTOM = 248, 315


def path_vertices(rng):
    """vertici (i, j) di terra: il sentiero largo 2 * HALF + 1, piu' qualche slargo sui lati"""
    verts = set()
    for (ax, ay), (bx, by) in zip(PATH, PATH[1:]):
        for x in range(min(ax, bx) // T - HALF, max(ax, bx) // T + HALF + 1):
            for y in range((min(ay, by) - OY) // T - HALF, (max(ay, by) - OY) // T + HALF + 1):
                verts.add((x, y))
    done = 0
    while done < BUMPS:
        (ax, ay), (bx, by) = rng.choice(list(zip(PATH, PATH[1:])))
        if ay != by or ay == PATH[-1][1]:
            continue
        x0 = rng.randrange(max(0, min(ax, bx)) // T + 2, max(ax, bx) // T - 5)
        # solo verso il basso (e verso l'alto nel primo tratto): due tratti non si uniscono mai
        side = rng.choice((-1, 1)) if ay == PATH[0][1] else 1
        j = (ay - OY) // T + side * (HALF + 1)
        new = verts | {(x, j) for x in range(x0, x0 + rng.randint(2, 4))}
        if len(new) > len(verts) and valid(new):
            verts, done = new, done + 1
    return verts


def corners(verts, i, j):
    return tuple(int(v in verts) for v in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)))


def valid(verts):
    """nel tileset mancano le diagonali"""
    return all(corners(verts, i + a, j + b) in terrain.WANG for i, j in verts for a in (-1, 0) for b in (-1, 0))


def draw_path(img, verts):
    sheet = terrain._sheet("plains.png")
    for j in range(-1, H // T + 1):
        for i in range(-1, W // T + 1):
            key = corners(verts, i, j)
            if any(key):
                img.paste(terrain._tile(sheet, terrain.WANG[key]).convert("RGB"), (i * T, OY + j * T))


def tower():
    """torre dai muri di walls.png: la cima ad anello accorciata, il fronte e la porta"""
    walls = load("walls.png")
    ring = walls.crop((16, 8, 64, 48))
    front = walls.crop((16, 56, 64, 96))
    img = Image.new("RGBA", (48, 56), (0, 0, 0, 0))
    img.paste((46, 50, 74, 255), (4, 6, 44, 20))     # dentro la cima: in ombra
    img.alpha_composite(ring.crop((0, 0, 48, 12)), (0, 0))
    img.alpha_composite(ring.crop((0, 30, 48, 40)), (0, 10))
    img.alpha_composite(front.crop((0, 4, 48, 40)), (0, 20))
    door = Image.open(MAPS.parent / "sprites" / "door.png").convert("RGBA").crop((0, 0, 16, 16))
    img.alpha_composite(door, (16, 39))
    return img


def main():
    rng = random.Random(SEED)
    sheets = {OBJ: load(OBJ), FEN: load(FEN)}

    def sprite(kind, n=0):
        if kind.startswith("fence"):
            return fence_image(sheets[FEN], kind, n)
        name, *box = {**SPRITE, "tree": TREE, "sign": SIGN}[kind]
        return sheets[name].crop(tuple(box))

    img = Image.new("RGB", (W, H), base.GRASS)
    draw_path(img, path_vertices(rng))
    terrain.draw_spots(img, rng, (0, 0, W, H), 9)
    terrain.draw_plants(img, rng, (4, 4, W - 4, H - 4), 16)
    base.draw_tufts(img, rng, (6, 6, W - 6, H - 6), 40)
    for _ in range(60):
        x, y = rng.randrange(8, W - 8), rng.randrange(8, H - 8)
        if all(img.getpixel((x + dx, y + dy)) == base.GRASS for dx in (-4, 0, 4) for dy in (-4, 0, 4)):
            rng.choice((tr.flower, tr.spot(tr.PEBBLE, ((0, 0), (1, 0), (0, 1)))))(img.load(), x, y)

    # bordi dello schermo: muri invisibili
    obstacles = [{"x": -20, "y": -20, "width": 20, "height": H + 40}, {"x": W, "y": -20, "width": 20, "height": H + 40}]
    rgba = img.convert("RGBA")
    placed = [(sprite(k, *n), x, y, k) for k, x, y, *n in ITEMS]
    t = tower()
    placed.append((t, TOWER_X, TOWER_BOTTOM - t.height, "tower"))
    for im, x, y, kind in sorted(placed, key=lambda it: it[2] + it[0].height):
        rgba.alpha_composite(im, (x, y))
        l, top, r, b = solid_box(im)
        o = {"x": x + l, "y": y + top, "width": r - l, "height": b - top}
        for (ax, ay), (bx, by) in zip(PATH, PATH[1:]):       # il sentiero resta libero
            if kind != "tower":
                assert (o["x"] > max(ax, bx) + 16 or o["x"] + o["width"] < min(ax, bx) - 16
                        or o["y"] > max(ay, by) + 16 or o["y"] + o["height"] < min(ay, by) - 16), f"{kind} {x},{y} sul sentiero"
        obstacles.append(o)
    rgba.convert("RGB").save(MAPS / "Potenze_map.png")

    data = {
        "width": W, "height": H,
        "player": {"x": 326, "y": 194},
        # baule (src/entities/Chest.js): area in cui si apre, lo sprite sta a (+32, +16)
        "chest": {"x": 232, "y": 168, "width": 80, "height": 48},
        "path": [list(p) for p in PATH],
        "tower": {"x": TOWER_X, "y": TOWER_BOTTOM - t.height, "width": t.width, "height": t.height},
        "enemies": [], "obstacles": obstacles, "water": [],
        "door": None, "tutorial": None, "potions": [],
    }
    (MAPS / "Potenze_map.json").write_text(json.dumps(data, indent=1), encoding="utf-8")
    print("ok", MAPS / "Potenze_map.png")


if __name__ == "__main__":
    main()
