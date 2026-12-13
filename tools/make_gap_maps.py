"""Solo web: varchi nei muri di alcune stanze della storia, per camminare meno e risolvere
di piu'. Riscrive assets/maps/<stanza>.png e .json per le stanze in GAPS.

Parte dalle mappe Tiled del gioco desktop (../MathBoy2/assets/images/maps/*.tmx, che restano
come sono) e le rende come tools/export_level_web.py del progetto Python, con due differenze:
  - le celle del varco spariscono, e le celle accanto diventano teste di muro;
  - i rettangoli di collisione che passano sul varco si tagliano in due.

Due tipi di muro:
  fence  staccionate (QX): autotile 4x4, colonna = collegamenti est/ovest, riga = sud/nord.
         Fermano il player ma non i proiettili ("obstacle_water" -> "water" nel json).
  wall   muri di pietra (EQ): finto 3D. Un muro orizzontale occupa due righe, la cima (26)
         e il fronte (42): il varco le prende tutte e due e le teste diventano gli angoli
         25/27 e 41/43. Un muro verticale e' una colonna di 32: sopra il varco finisce con 40,
         sotto ricomincia con 24. Fermano anche i proiettili ("obstacle" -> "obstacles").

ATTENZIONE: rilanciare export_level_web.py rimette le mappe del desktop, senza varchi.
Dopo, rilancia questo script.

    python tools/make_gap_maps.py
"""
import json
import os
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
os.environ.setdefault("SDL_AUDIODRIVER", "dummy")

import pygame  # noqa: E402
import pytmx  # noqa: E402

WEB = Path(__file__).resolve().parent.parent
TMX_DIR = WEB.parent / "MathBoy2" / "assets" / "images" / "maps"
OUT = WEB / "assets" / "maps"
TILE = 16
FLAGS = 0xE0000000  # bit di ribaltamento dei gid di Tiled

# varchi: (colonna, riga) della prima e dell'ultima cella da togliere. Per i muri di pietra
# orizzontali si indica solo la riga della cima: quella del fronte, sotto, va via da se'.
# 3 celle = 48 px (la hitbox del player e' 12x16)
GAPS = {
    "QX_1": ("fence", [
        ((14, 22), (16, 22)),  # stanza in basso <-> corridoio di sinistra
        ((25, 18), (25, 20)),  # stanzino centrale <-> rientranza a destra (e da li' in basso)
        ((19, 7), (19, 9)),    # stanza in alto a sinistra <-> stanza in alto a destra
    ]),
    "QX_2": ("fence", [
        ((13, 18), (15, 18)),  # meta' di sopra <-> meta' di sotto, a sinistra del vaso centrale
        ((23, 18), (25, 18)),  # ... e a destra
        ((11, 21), (11, 23)),  # corsia di sinistra <-> meta' di sotto
        ((27, 13), (27, 15)),  # corsia di destra <-> meta' di sopra
    ]),
    "EQ_2": ("wall", [
        ((18, 28), (21, 28)),  # anello di mezzo, lato di sotto: sotto l'apertura della U centrale
        ((10, 18), (10, 20)),  # anello di mezzo, lato sinistro
        ((29, 18), (29, 20)),  # anello di mezzo, lato destro
    ]),
    "EQ_3": ("wall", [
        ((6, 11), (8, 11)),    # stanza di sinistra <-> stanza in alto a sinistra (la porta)
        ((20, 14), (20, 16)),  # corridoio in alto <-> stanza centrale
        ((22, 18), (24, 18)),  # stanza centrale <-> stanza in basso al centro
    ]),
}

# --- staccionate: autotile, indice nel tileset = riga * 4 + colonna ---
COL = {(False, False): 0, (True, False): 1, (True, True): 2, (False, True): 3}  # (est, ovest)
ROW = {(False, True): 0, (True, True): 1, (True, False): 2, (False, False): 3}  # (nord, sud)


def links(i):
    col, row = i % 4, i // 4
    return {"e": col in (1, 2), "w": col in (2, 3), "s": row in (0, 1), "n": row in (1, 2)}


def tile_index(l):
    return ROW[(l["n"], l["s"])] * 4 + COL[(l["e"], l["w"])]


# --- muri di pietra (walls.png, 8 colonne) ---
W_TOP, W_FRONT, W_VERT = 26, 42, 32
W_TOP_END = {"left": 27, "right": 25}      # testa della cima: a sinistra del varco, a destra
W_FRONT_END = {"left": 43, "right": 41}
W_VERT_END = {"above": 40, "below": 24}    # testa sopra il varco (fondo), sotto (cima)


def horizontal(gap):
    (x0, y0), (x1, y1) = gap
    assert x0 == x1 or y0 == y1, gap
    return y0 == y1 and x0 != x1


def gap_cells(kind, gap):
    (x0, y0), (x1, y1) = gap
    rows = range(y0, y1 + 2) if kind == "wall" and horizontal(gap) else range(y0, y1 + 1)
    return [(x, y) for x in range(x0, x1 + 1) for y in rows]


def first_gid(root, source):
    return next(int(ts.get("firstgid")) for ts in root.findall("tileset") if ts.get("source") == source)


def open_gaps(root, kind, gaps):
    first = first_gid(root, "fences.tsx" if kind == "fence" else "walls.tsx")
    count = 16 if kind == "fence" else 64
    local = lambda g: (g & ~FLAGS) - first
    mine = lambda g: 0 <= local(g) < count
    W = int(root.get("width"))
    for layer in root.findall("layer"):
        data_el = layer.find("data")
        data = [int(v) for v in data_el.text.replace("\n", "").split(",")]
        if not any(mine(g) for g in data):
            continue
        at = lambda x, y: data[y * W + x]

        def put(x, y, index, expect):
            g = at(x, y)
            assert mine(g) and local(g) in expect, f"{layer.get('name')}: {x},{y} e' {local(g)}, atteso {expect}"
            data[y * W + x] = (g & FLAGS) | (first + index)

        for gap in gaps:
            for x, y in gap_cells(kind, gap):
                assert mine(at(x, y)), f"{layer.get('name')}: nessun muro in {x},{y}"
                data[y * W + x] = 0
            (x0, y0), (x1, y1) = gap
            if kind == "fence":
                # i vicini non si collegano piu' alle celle tolte
                for x, y in gap_cells(kind, gap):
                    for dx, dy, side in ((1, 0, "w"), (-1, 0, "e"), (0, 1, "n"), (0, -1, "s")):
                        g = at(x + dx, y + dy)
                        if mine(g):
                            l = links(local(g))
                            l[side] = False
                            put(x + dx, y + dy, tile_index(l), range(16))
            elif horizontal(gap):
                put(x0 - 1, y0, W_TOP_END["left"], [W_TOP])
                put(x0 - 1, y0 + 1, W_FRONT_END["left"], [W_FRONT])
                put(x1 + 1, y0, W_TOP_END["right"], [W_TOP])
                put(x1 + 1, y0 + 1, W_FRONT_END["right"], [W_FRONT])
            else:
                put(x0, y0 - 1, W_VERT_END["above"], [W_VERT])
                put(x0, y1 + 1, W_VERT_END["below"], [W_VERT])
        rows = [",".join(map(str, data[y * W:(y + 1) * W])) for y in range(len(data) // W)]
        data_el.text = "\n" + ",\n".join(rows) + "\n"


def cut(rect, kind, gap):
    """toglie dal rettangolo (x, y, w, h) la striscia del varco, lungo il muro"""
    cells = gap_cells(kind, gap)
    gx0, gy0 = min(c[0] for c in cells) * TILE, min(c[1] for c in cells) * TILE
    gx1, gy1 = (max(c[0] for c in cells) + 1) * TILE, (max(c[1] for c in cells) + 1) * TILE
    x, y, w, h = rect
    if x >= gx1 or x + w <= gx0 or y >= gy1 or y + h <= gy0:
        return [rect]
    if horizontal(gap):  # muro orizzontale: si taglia in x
        parts = [(x, y, gx0 - x, h), (gx1, y, x + w - gx1, h)]
    else:
        parts = [(x, y, w, gy0 - y), (x, gy1, w, y + h - gy1)]
    return [p for p in parts if p[2] > 1 and p[3] > 1]


def build(name, kind, gaps):
    root = ET.parse(TMX_DIR / f"{name}.tmx").getroot()
    open_gaps(root, kind, gaps)
    # tileset con percorso assoluto: il .tmx modificato si carica da una cartella temporanea
    for ts in root.findall("tileset"):
        ts.set("source", str(TMX_DIR / ts.get("source")))
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / f"{name}.tmx"
        ET.ElementTree(root).write(path, encoding="UTF-8", xml_declaration=True)
        tmx = pytmx.load_pygame(str(path))

    w, h = tmx.width * tmx.tilewidth, tmx.height * tmx.tileheight
    bg = pygame.Surface((w, h))
    for layer in tmx.visible_layers:
        if isinstance(layer, pytmx.TiledTileLayer) and "ground" in layer.name:
            for x, y, gid in layer:
                img = tmx.get_tile_image_by_gid(gid)
                if img:
                    bg.blit(img, (x * TILE, y * TILE))
    pygame.image.save(bg, str(OUT / f"{name}.png"))

    # rettangoli che il muro tagliato aveva nel json: acqua per le staccionate, ostacoli per la pietra
    tiled_name, json_key = ("obstacle_water", "water") if kind == "fence" else ("obstacle", "obstacles")
    rects = []
    for obj in tmx.objects:
        if obj.name == tiled_name:
            parts = [(obj.x, obj.y, obj.width, obj.height)]
            for gap in gaps:
                parts = [p for r in parts for p in cut(r, kind, gap)]
            rects += [dict(zip(("x", "y", "width", "height"), (round(v, 2) for v in r))) for r in parts]

    json_path = OUT / f"{name}.json"
    data = json.loads(json_path.read_text(encoding="utf-8"))
    data[json_key] = rects  # il resto (player, nemici, porta) resta quello del desktop
    json_path.write_text(json.dumps(data, indent=1), encoding="utf-8")
    print(f"{name}: {len(gaps)} varchi, {len(rects)} rettangoli in \"{json_key}\"")


def main():
    pygame.display.init()
    pygame.display.set_mode((1, 1))
    for name, (kind, gaps) in GAPS.items():
        build(name, kind, gaps)


if __name__ == "__main__":
    main()
