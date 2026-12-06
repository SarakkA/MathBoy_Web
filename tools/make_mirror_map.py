"""Genera assets/maps/Specchio_map.png e .json: la stanza della modalita' Specchio.

Stanza grande quanto lo schermo (640x360, la camera non scorre) con lo stesso bordo a
scarpata di Sistemi_map (tools/make_systems_map.py) e i due corridoi d'acqua verticali di
Freestyle_map, piu' larghi: sopra l'acqua galleggiano le equazioni, e sull'azzurro i loro
colpi scuri si vedono bene. Anche gli stagni sono ritagliati da Freestyle_map.png a
"9 fette" (angoli fissi, lati ripetuti).

    python tools/make_mirror_map.py
"""
import json
import random
from pathlib import Path

from PIL import Image

from make_systems_map import (
    MAPS, SRC, W, H, LIGHT, GRASS, TL, TR, BL, BR, TOP, BOTTOM, LEFT, RIGHT,
    BX, BY, BOX_W, BOX_H, tile_x, tile_y, draw_tufts,
)

WATER = (77, 138, 179)

# stagno di sinistra di Freestyle_map.png (left, top, right, bottom): angoli 24x24,
# lati ripetuti ogni 16 px
PTL, PTR = (174, 93, 198, 117), (250, 93, 274, 117)
PBL, PBR = (174, 363, 198, 387), (250, 363, 274, 387)
PTOP, PBOTTOM = (198, 93, 214, 117), (198, 363, 214, 387)
PLEFT, PRIGHT = (174, 200, 198, 216), (250, 200, 274, 216)
PC = 24          # lato degli angoli
P_INSET = 4      # l'acqua vera comincia qualche px dentro il disegno (ciuffi d'erba sul bordo)

# zona calpestabile della stanza (dentro gli ostacoli): x 46..586, y 35..344
POOL_W, POOL_H = 130, 244
POOL_Y = 68
POOLS_X = (116, 386)  # corsie: 70 a sinistra, 140 al centro, 70 a destra


def draw_arena(img, src):
    """bordo a scarpata, come Sistemi_map"""
    img.paste(GRASS, (BX + 16, BY + 24, BX + BOX_W - 16, BY + BOX_H - 24))
    tile_x(img, src, TOP, BX + 32, BX + BOX_W - 32, BY)
    tile_x(img, src, BOTTOM, BX + 32, BX + BOX_W - 32, BY + BOX_H - 32)
    tile_y(img, src, LEFT, BX, BY + 32, BY + BOX_H - 32)
    tile_y(img, src, RIGHT, BX + BOX_W - 32, BY + 32, BY + BOX_H - 32)
    img.paste(src.crop(TL), (BX, BY))
    img.paste(src.crop(TR), (BX + BOX_W - 32, BY))
    img.paste(src.crop(BL), (BX, BY + BOX_H - 32))
    img.paste(src.crop(BR), (BX + BOX_W - 32, BY + BOX_H - 32))
    img.paste(LIGHT, (BX + BOX_W - 32, BY, BX + BOX_W, BY + 6))  # fondo del cartello di Freestyle


def draw_pool(img, src, x, y, w, h):
    img.paste(WATER, (x + PC, y + PC, x + w - PC, y + h - PC))
    tile_x(img, src, PTOP, x + PC, x + w - PC, y)
    tile_x(img, src, PBOTTOM, x + PC, x + w - PC, y + h - PC)
    tile_y(img, src, PLEFT, x, y + PC, y + h - PC)
    tile_y(img, src, PRIGHT, x + w - PC, y + PC, y + h - PC)
    img.paste(src.crop(PTL), (x, y))
    img.paste(src.crop(PTR), (x + w - PC, y))
    img.paste(src.crop(PBL), (x, y + h - PC))
    img.paste(src.crop(PBR), (x + w - PC, y + h - PC))


def main():
    rng = random.Random(11)
    src = Image.open(MAPS / SRC).convert("RGB")
    img = Image.new("RGB", (W, H), LIGHT)
    draw_arena(img, src)
    for px in POOLS_X:
        draw_pool(img, src, px, POOL_Y, POOL_W, POOL_H)
    # ciuffi d'erba nelle corsie (draw_tufts li mette solo sul prato libero)
    draw_tufts(img, rng, (BX + 30, BY + 40, BX + BOX_W - 30, BY + BOX_H - 30), 40)
    img.save(MAPS / "Specchio_map.png")

    # ostacoli come Sistemi_map ma senza porta; l'acqua ferma il player, non i proiettili
    top_h = 21
    obstacles = [
        {"x": BX, "y": BY, "width": BOX_W, "height": top_h},
        {"x": BX, "y": BY, "width": 22, "height": BOX_H},
        {"x": BX + BOX_W - 30, "y": BY, "width": 30, "height": BOX_H},
        {"x": BX, "y": BY + BOX_H - 32 + 22, "width": BOX_W, "height": 20},
    ]
    water = [
        {"x": px + P_INSET, "y": POOL_Y + P_INSET, "width": POOL_W - 2 * P_INSET, "height": POOL_H - 2 * P_INSET}
        for px in POOLS_X
    ]
    cx = (BX + 22 + BX + BOX_W - 30) // 2   # centro della corsia di mezzo
    data = {
        "width": W,
        "height": H,
        "player": {"x": cx, "y": 290},
        # equazioni: al centro degli stagni (la scena le fa andare su e giu')
        "enemies": [{"x": px + POOL_W // 2, "y": POOL_Y + POOL_H // 2} for px in POOLS_X],
        # da dove escono gli scheletri: le quattro corsie laterali e le due di mezzo
        "spawns": [
            {"x": BX + 58, "y": BY + 46}, {"x": BX + BOX_W - 66, "y": BY + 46},
            {"x": BX + 58, "y": BY + BOX_H - 30}, {"x": BX + BOX_W - 66, "y": BY + BOX_H - 30},
            {"x": cx, "y": BY + 46}, {"x": cx, "y": BY + BOX_H - 30},
        ],
        "pools": [{"x": px, "y": POOL_Y, "width": POOL_W, "height": POOL_H} for px in POOLS_X],
        "obstacles": obstacles,
        "water": water,
        "door": None,
        "chest": None,
        "tutorial": None,
        "potions": [],
    }
    (MAPS / "Specchio_map.json").write_text(json.dumps(data, indent=1), encoding="utf-8")
    print("ok", MAPS / "Specchio_map.png")


if __name__ == "__main__":
    main()
