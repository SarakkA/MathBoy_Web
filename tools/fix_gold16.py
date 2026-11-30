"""Ripara i caratteri spezzati di assets/fonts/gold16.png.

Il font a 16 px ha tratti di 1 px con dei pixel mancanti: in 0, 2, 3, 5, 6, 8, 9, x, y
alcuni pezzi non si toccano nemmeno in diagonale e a schermo il numero sembra rotto.
Per ogni carattere delle formule si ricollegano i pezzi staccati aggiungendo il pixel che
tocca entrambi (pezzi a distanza 2); il resto del font non cambia. Idempotente.

    python tools/fix_gold16.py            ripara il font
    python tools/fix_gold16.py --check    dice solo quali caratteri sono spezzati
"""
import re
import sys
from pathlib import Path

from PIL import Image

FONT = Path(__file__).resolve().parent.parent / "assets" / "fonts" / "gold16"
CHARS = "0123456789xyab()"  # quello che compare nelle formule (a, b: Parametrico)
NEIGHBORS = [(dx, dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy]


def components(pts):
    """pezzi 8-connessi (si toccano anche in diagonale), dal piu' grande"""
    seen, out = set(), []
    for p in sorted(pts):
        if p in seen:
            continue
        comp, stack = {p}, [p]
        seen.add(p)
        while stack:
            a, b = stack.pop()
            for dx, dy in NEIGHBORS:
                q = (a + dx, b + dy)
                if q in pts and q not in seen:
                    seen.add(q)
                    comp.add(q)
                    stack.append(q)
        out.append(comp)
    return sorted(out, key=len, reverse=True)


def bridge(pts, w, h):
    """aggiunge un pixel che unisce il pezzo piu' grande al pezzo piu' vicino; None se non c'e'"""
    comps = components(pts)
    if len(comps) < 2:
        return None
    main = comps[0]
    best = None
    for other in comps[1:]:
        for (ax, ay) in main:
            for (bx, by) in other:
                dx, dy = bx - ax, by - ay
                if max(abs(dx), abs(dy)) != 2:
                    continue
                # pixel vicino a entrambi; a parita' il punto medio esatto e i tratti dritti
                px, py = ax + (dx > 0) - (dx < 0), ay + (dy > 0) - (dy < 0)
                if abs(bx - px) > 1 or abs(by - py) > 1:
                    continue
                score = (dx % 2 or dy % 2, abs(dx) + abs(dy))
                if 0 <= px < w and 0 <= py < h and (best is None or score < best[0]):
                    best = (score, (px, py))
    return best and best[1]


def main():
    check = "--check" in sys.argv
    xml = FONT.with_suffix(".xml").read_text(encoding="utf-8")
    img = Image.open(FONT.with_suffix(".png")).convert("RGBA")
    pix = img.load()
    changed = 0
    for m in re.finditer(r'<char id="(\d+)" x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"', xml):
        cid, x, y, w, h = map(int, m.groups())
        ch = chr(cid)
        if ch not in CHARS:
            continue
        pts = {(i, j) for i in range(w) for j in range(h) if pix[x + i, y + j][3] > 128}
        n0 = len(components(pts))
        added = []
        while not check:
            p = bridge(pts, w, h)
            if p is None:
                break
            pts.add(p)
            added.append(p)
            pix[x + p[0], y + p[1]] = (255, 255, 255, 255)
        if n0 > 1 or added:
            print(f"{ch!r}: {n0} pezzi -> {len(components(pts))}, +{len(added)} px")
        changed += len(added)
    if changed:
        img.save(FONT.with_suffix(".png"))
    print("pixel aggiunti:", changed)


if __name__ == "__main__":
    main()
