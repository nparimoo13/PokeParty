"""Download CC0/CC-BY lofi beds from OpenGameArt into public/music/."""
from __future__ import annotations

import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "public" / "music"
UA = {"User-Agent": "PokéParty/0.1 (fan game; music fetch)"}

# Direct OGA file paths (CC0 unless noted). We credit authors in the app.
TRACKS = [
    {
        "file": "rainy-forest.mp3",
        "url": "https://opengameart.org/sites/default/files/Rainy%20Forest.mp3",
        "title": "Rainy Forest",
        "artist": "TAD",
        "license": "CC0",
        "page": "https://opengameart.org/content/lofi-compilation",
    },
    {
        "file": "morning-rain.mp3",
        "url": "https://opengameart.org/sites/default/files/Morning%20rain.mp3",
        "title": "Morning rain",
        "artist": "TAD",
        "license": "CC0",
        "page": "https://opengameart.org/content/lofi-compilation",
    },
    {
        "file": "cat-caffe.mp3",
        "url": "https://opengameart.org/sites/default/files/Cat%20caffe.mp3",
        "title": "Cat caffe",
        "artist": "TAD",
        "license": "CC0",
        "page": "https://opengameart.org/content/lofi-compilation",
    },
    {
        "file": "florist.mp3",
        "url": "https://opengameart.org/sites/default/files/Florist.mp3",
        "title": "Florist",
        "artist": "TAD",
        "license": "CC0",
        "page": "https://opengameart.org/content/lofi-compilation",
    },
    {
        "file": "chill-lofi.mp3",
        "url": "https://opengameart.org/sites/default/files/ChillLofiR.mp3",
        "title": "Chill lofi inspired",
        "artist": "omfgdude",
        "license": "CC0",
        "page": "https://opengameart.org/content/chill-lofi-inspired",
    },
    {
        "file": "rainy-city.mp3",
        "url": "https://opengameart.org/sites/default/files/8_bit_rainy_city_lofi.mp3",
        "title": "Rainy City",
        "artist": "TAD",
        "license": "CC-BY 4.0",
        "page": "https://opengameart.org/content/rainy-city",
    },
]


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as res:
        return res.read()


def main() -> None:
    DEST.mkdir(parents=True, exist_ok=True)
    for t in TRACKS:
        dest = DEST / t["file"]
        print(f"GET {t['url']}")
        try:
            data = get(t["url"])
        except Exception as e:
            print(f"  fail {e}")
            continue
        if len(data) < 20_000 or data[:4] == b"<htm" or data[:9] == b"<!DOCTYPE":
            print(f"  skip (not audio, {len(data)} bytes)")
            continue
        dest.write_bytes(data)
        print(f"  wrote {dest.name} ({len(data)} bytes)")


if __name__ == "__main__":
    main()
