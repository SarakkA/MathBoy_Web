"""Genera assets/maps/Sistemi_map.png e .json: la stanza della modalita' Sistemi.

Stanza grande quanto lo schermo (640x360, la camera non scorre) con i muri di pietra
della stanza del boss di Eqz (EQ_4.png, ritagliati a "9 fette": angoli fissi, lati ripetuti
ogni 16 px come i mattoni) e un pavimento chiaro e uniforme con una griglia leggera,
cosi' le formule nere si leggono bene.

    python tools/make_systems_map.py
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
MAPS = ROOT / "assets" / "maps"

W, H = 640, 360
OUTSIDE = (40, 44, 60)       # fuori dalla stanza
FLOOR = (226, 208, 172)      # pavimento
GRID = (214, 195, 158)       # fughe tra le piastrelle
TILE = 32
SRC_FLOOR = (157, 118, 88)   # pavimento di EQ_4: diventa trasparente nei pezzi ritagliati

# pezzi di EQ_4.png (left, top, right, bottom); i lati si ripetono ogni 16 px
TL, TR = (64, 57, 96, 96), (544, 57, 576, 96)
BL, BR = (64, 544, 96, 576), (544, 544, 576, 576)
TOP, BOTTOM = (96, 57, 112, 96), (96, 544, 112, 576)
LEFT, RIGHT = (64, 96, 96, 112), (544, 96, 576, 112)

N_X, N_Y = 32, 16                   # ripetizioni dei lati
BOX_W = 32 + 32 + 16 * N_X          # 576
BOX_H = 39 + 32 + 16 * N_Y          # 327
BX = (W - BOX_W) // 2               # 32
BY = 18


def piece(src, box):
    p = src.crop(box).convert("RGBA")
    px = p.load()
    for y in range(p.height):
        for x in range(p.width):
            if px[x, y][:3] == SRC_FLOOR:
                px[x, y] = (0, 0, 0, 0)
    return p


def main():
    src = Image.open(MAPS / "EQ_4.png").convert("RGB")
    img = Image.new("RGBA", (W, H), OUTSIDE + (255,))
    d = ImageDraw.Draw(img)

    # pavimento con le fughe, dentro i muri
    fx0, fy0, fx1, fy1 = BX + 16, BY + 23, BX + BOX_W - 19, BY + BOX_H - 22
    d.rectangle((fx0, fy0, fx1, fy1), fill=FLOOR)
    for x in range(fx0 + TILE, fx1, TILE):
        d.line((x, fy0, x, fy1), fill=GRID)
    for y in range(fy0 + TILE, fy1, TILE):
        d.line((fx0, y, fx1, y), fill=GRID)

    paste = lambda box, x, y: img.alpha_composite(piece(src, box), (x, y))
    for i in range(N_X):
        paste(TOP, BX + 32 + 16 * i, BY)
        paste(BOTTOM, BX + 32 + 16 * i, BY + BOX_H - 32)
    for j in range(N_Y):
        paste(LEFT, BX, BY + 39 + 16 * j)
        paste(RIGHT, BX + BOX_W - 32, BY + 39 + 16 * j)
    paste(TL, BX, BY)
    paste(TR, BX + BOX_W - 32, BY)
    paste(BL, BX, BY + BOX_H - 32)
    paste(BR, BX + BOX_W - 32, BY + BOX_H - 32)
    img.convert("RGB").save(MAPS / "Sistemi_map.png")

    # muri come in EQ_4: il muro in alto ha un varco di 16 px per la porta
    # porta a sinistra: al centro in alto c'e' il cronometro dell'HUD
    door_x, door_y = BX + 64, BY + 7
    obstacles = [
        {"x": BX, "y": BY, "width": door_x - BX, "height": 21},
        {"x": door_x + 16, "y": BY, "width": BX + BOX_W - door_x - 16, "height": 21},
        {"x": door_x - 6, "y": BY - 7, "width": 28, "height": 16},
        {"x": BX, "y": BY, "width": 17, "height": BOX_H},
        {"x": BX + BOX_W - 20, "y": BY, "width": 20, "height": BOX_H},
        {"x": BX, "y": BY + BOX_H - 21, "width": BOX_W, "height": 21},
    ]
    data = {
        "width": W,
        "height": H,
        "player": {"x": W // 2, "y": 290},
        "enemies": [{"x": W // 2, "y": 130}],   # centro del sistema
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
