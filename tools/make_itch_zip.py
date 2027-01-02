"""Crea lo zip da caricare su itch.io (gioco HTML): dist/mathboy-itch-<versione>.zip

    python tools/make_itch_zip.py

Dentro ci sono solo i file del gioco (index.html, assets, lib, src). Nella copia, e solo li',
edition.js passa da "web" a "itch": extra aperti, musica, multiplayer in beta (src/config/edition.js).
"""

import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FOLDERS = ["assets", "lib", "src"]
EDITION = "src/config/edition.js"

# testi fissi della pagina: su itch la lingua iniziale non e' per forza l'italiano
PAGE_TEXTS = [
    ('<html lang="it">', '<html lang="en">'),
    ("<title>MathBoy (web)</title>", "<title>MathBoy</title>"),
    ("Ruota il telefono", "Rotate your phone"),
    ("Browser troppo vecchio: serve Chrome, Edge o Firefox aggiornato.",
     "Your browser is too old: please use an up-to-date Chrome, Edge or Firefox."),
]


def replace_once(text, old, new):
    if text.count(old) != 1:
        raise SystemExit(f"Testo da sostituire non trovato (o ripetuto): {old}")
    return text.replace(old, new)


def main():
    edition = (ROOT / EDITION).read_text(encoding="utf-8")
    version = re.search(r'VERSION = "([\w.-]+)"', edition).group(1)
    edition = replace_once(edition, 'const BUILD = "web";', 'const BUILD = "itch";')
    page = (ROOT / "index.html").read_text(encoding="utf-8")
    for old, new in PAGE_TEXTS:
        page = replace_once(page, old, new)

    changed = {"index.html": page, EDITION: edition}
    if not list((ROOT / "assets/music").glob("*.mp3")):
        raise SystemExit("Mancano le musiche: prima lancia  python tools/make_music.py")
    files = [ROOT / "index.html"]
    for folder in FOLDERS:
        files += sorted(p for p in (ROOT / folder).rglob("*") if p.is_file())

    out = ROOT / "dist" / f"mathboy-itch-{version}.zip"
    out.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for path in files:
            name = path.relative_to(ROOT).as_posix()
            z.writestr(name, changed[name] if name in changed else path.read_bytes())
    print(f"{out}  ({len(files)} file, {out.stat().st_size / 1e6:.1f} MB)")
    if 'FEEDBACK_URL = "";' in edition:
        print("Attenzione: FEEDBACK_URL e' vuoto, il bottone Feedback non compare.")


if __name__ == "__main__":
    main()
