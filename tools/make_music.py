"""Prepara le musiche della versione itch: assets/music/*.mp3, dai brani del gioco desktop.

    python tools/make_music.py [cartella dei brani]      (serve ffmpeg)

Li rende leggeri (96 kbit/s) e tutti allo stesso volume basso, sotto gli effetti sonori.
assets/music/ e' in .gitignore: la licenza di JDSherbert vieta di condividere i file da soli,
e il repo e' pubblico. Dentro il gioco (lo zip di itch) invece si possono usare.
"""

import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "MathBoy2/assets/musics"
OUT = ROOT / "assets/music"
LOUDNESS = -28   # LUFS

# nome in src/core/music.js -> brano (JDSherbert: menu e world_q; gli altri HydroGene)
TRACKS = {
    "menu": "JDSherbert - Minigame Music Pack - A Minor Distraction",
    "world_z": "02. Lively City",
    "world_q": "JDSherbert - Minigame Music Pack - Beach Vibes",
    "world_zx": "04. Peaceful Village",
    "world_qx": "08. Wood Forest Town",
    "world_eq": "23. Pyramid",
    "boss": "27. The Evil One",
    "survivor": "14. Traveling the Sky",
    "one_minute": "05. Long Journey",
    "library": "22. Ancient Library",
    "battle": "16. Battle Theme III (loop)",
}


def convert(item):
    name, title = item
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(SOURCE / f"{title}.mp3"), "-map", "0:a",
                    "-af", f"loudnorm=I={LOUDNESS}:TP=-3:LRA=11", "-ar", "44100", "-b:a", "96k",
                    str(OUT / f"{name}.mp3")], check=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(convert, TRACKS.items()))
    print(f"{len(TRACKS)} brani, {sum(p.stat().st_size for p in OUT.glob('*.mp3')) / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
