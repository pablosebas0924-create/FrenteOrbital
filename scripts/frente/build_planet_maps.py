#!/usr/bin/env python3
"""Build the Frente Orbital Moon and Mars maps from real NASA/USGS data.

Sources (public domain, NASA / USGS):
  Moon  LRO LOLA elevation   ldem_16_uint.tif   (NASA SVS CGI Moon Kit)
        LRO LROC colour       lroc_color_poles_4k.jpg (NASA SVS CGI Moon Kit)
  Mars  MGS MOLA elevation   Mars_MGS_MOLA_DEM_mosaic_global_463m (USGS)
        Viking MDIM 2.1 colour mosaic, colourised 1 km (USGS)

All four are simple cylindrical (equirectangular) global maps, centred on
longitude 0. The terrain image's blue channel carries the elevation the map
generator reads (140 lowest .. 200 highest); impassable tiles (black) are
the steepest crater walls and scarps and, on Mars, the polar ice caps. The
real colour imagery becomes the map's land layer.

Usage:
  python3 scripts/frente/build_planet_maps.py SOURCE_DIR
  (SOURCE_DIR holds moon_ldem16.tif, moon_color_4k.jpg, mars_mola.png and
   mars_viking.jpg), then: npm run gen-maps -- --maps=lunafrente,martefrente
  and last: python3 scripts/frente/build_planet_maps.py --thumbnails
  (the map pickers' thumbnails show the real colour, not the terrain).
"""

import json
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "map-generator" / "assets" / "maps"
W, H = 2800, 1400


def pixel(lat: float, lon: float) -> list[int]:
    """Map pixel of a latitude/longitude (east positive)."""
    x = int(round((lon + 180.0) / 360.0 * W)) % W
    y = int(round((90.0 - lat) / 180.0 * H))
    return [min(W - 1, max(0, x)), min(H - 1, max(0, y))]


def terrain(elev: np.ndarray, steep_pct: float, extra_block=None) -> np.ndarray:
    """RGBA terrain image: blue = elevation, black = impassable."""
    e = elev.astype(np.float32)
    lo, hi = np.percentile(e, 0.5), np.percentile(e, 99.7)
    n = np.clip((e - lo) / max(1e-6, hi - lo), 0.0, 1.0)
    # A gentle curve keeps the plains wide and the peaks rare.
    blue = (140 + 60 * n**1.15).astype(np.uint8)
    # Slope, relative to the map's own relief, on a lightly smoothed DEM.
    s = cv2.GaussianBlur(e, (0, 0), 1.2)
    gx = cv2.Sobel(s, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(s, cv2.CV_32F, 0, 1, ksize=3)
    # Equirectangular: a pixel is narrower towards the poles.
    lat = np.linspace(90, -90, H, dtype=np.float32)[:, None]
    gx = gx / np.maximum(np.cos(np.radians(lat)), 0.2)
    slope = np.hypot(gx, gy)
    block = slope > np.percentile(slope, 100 - steep_pct)
    # Thin walls only: drop specks so the ground stays passable.
    block = cv2.morphologyEx(
        block.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)
    )
    if extra_block is not None:
        block = np.maximum(block, extra_block.astype(np.uint8))
    img = np.zeros((H, W, 4), np.uint8)
    img[..., 0] = blue  # BGR order for OpenCV: channel 0 is blue
    img[..., 1] = blue
    img[..., 2] = blue
    img[..., 3] = 255
    img[block > 0, :3] = 0
    return img


def write(name: str, img: np.ndarray, layer: np.ndarray, layer_id: str) -> None:
    out = ASSETS / name
    out.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out / "image.png"), img)
    cv2.imwrite(str(out / f"{layer_id}.png"), layer)
    print(f"wrote {out}")


def moon(src: Path) -> None:
    dem = cv2.imread(str(src / "moon_ldem16.tif"), cv2.IMREAD_UNCHANGED)
    dem = cv2.resize(dem.astype(np.float32), (W, H), interpolation=cv2.INTER_AREA)
    img = terrain(dem, steep_pct=3.2)
    col = cv2.imread(str(src / "moon_color_4k.jpg"), cv2.IMREAD_COLOR)
    col = cv2.resize(col, (W, H), interpolation=cv2.INTER_AREA)
    write("lunafrente", img, col, "lunaroc")


def mars(src: Path) -> None:
    dem = cv2.imread(str(src / "mars_mola.png"), cv2.IMREAD_GRAYSCALE)
    dem = cv2.resize(dem.astype(np.float32), (W, H), interpolation=cv2.INTER_AREA)
    lat = np.linspace(90, -90, H)[:, None] * np.ones((1, W))
    ice = np.abs(lat) > 84.0  # the polar ice caps
    img = terrain(dem, steep_pct=2.4, extra_block=ice)
    col = cv2.imread(str(src / "mars_viking.jpg"), cv2.IMREAD_REDUCED_COLOR_4)
    col = cv2.resize(col, (W, H), interpolation=cv2.INTER_AREA)
    write("martefrente", img, col, "marsviking")


# Nations: real seas, craters, landing sites and regions.
MOON_NATIONS = [
    ("Mare Tranquillitatis", 8.5, 31.4),
    ("Base Apolo 11", 0.7, 23.5),
    ("Mare Serenitatis", 28.0, 17.5),
    ("Mare Imbrium", 32.8, -15.6),
    ("Mare Crisium", 17.0, 59.1),
    ("Mare Fecunditatis", -7.8, 51.3),
    ("Mare Nectaris", -15.2, 35.5),
    ("Mare Nubium", -21.3, -16.6),
    ("Mare Humorum", -24.4, -38.6),
    ("Oceanus Procellarum", 18.4, -57.4),
    ("Copernico", 9.6, -20.1),
    ("Kepler", 8.1, -38.0),
    ("Aristarco", 23.7, -47.4),
    ("Platon", 51.6, -9.4),
    ("Tycho", -43.3, -11.4),
    ("Clavius", -58.6, -14.7),
    ("Shackleton", -80.0, 110.0),
    ("Mare Frigoris", 56.0, 1.4),
    ("Langrenus", -8.9, 61.0),
    ("Petavius", -25.1, 60.4),
    ("Grimaldi", -5.2, -68.6),
    ("Mare Orientale", -19.4, -92.8),
    ("Hertzsprung", 2.6, -129.2),
    ("Korolev", -4.0, -157.4),
    ("Apolo (crater)", -36.1, -151.8),
    ("Aitken", -16.8, 173.4),
    ("Tsiolkovski", -20.4, 129.1),
    ("Mare Moscoviense", 27.3, 147.9),
    ("Chang'e 4", -45.4, 177.6),
    ("Mare Smythii", 1.3, 87.5),
    ("Mare Marginis", 13.3, 86.1),
    ("Polo Norte Lunar", 82.0, 30.0),
]

MARS_NATIONS = [
    ("Olympus Mons", 18.6, -133.8),
    ("Tharsis", 2.0, -112.0),
    ("Valles Marineris", -13.9, -59.2),
    ("Hellas", -42.4, 70.5),
    ("Argyre", -49.7, -43.4),
    ("Elysium", 24.8, 146.9),
    ("Utopia", 46.7, 117.5),
    ("Arabia Terra", 22.8, 5.0),
    ("Syrtis Major", 8.4, 69.5),
    ("Crater Jezero", 18.4, 77.5),
    ("Crater Gale", -5.4, 137.8),
    ("Meridiani", 0.2, -5.5),
    ("Crater Gusev", -14.5, 175.4),
    ("Isidis", 12.9, 87.0),
    ("Acidalia", 49.8, -20.9),
    ("Chryse", 22.3, -49.9),
    ("Cydonia", 40.7, -9.5),
    ("Tempe Terra", 39.9, -70.4),
    ("Amazonis", 24.4, -163.2),
    ("Noachis", -45.0, -5.0),
    ("Terra Sabaea", 2.0, 42.0),
    ("Terra Cimmeria", -34.7, 145.0),
    ("Promethei Terra", -64.4, 97.0),
    ("Terra Sirenum", -39.7, -150.0),
    ("Daedalia", -18.0, -125.0),
    ("Vastitas Borealis", 70.0, 0.0),
    ("Arcadia", 47.2, -167.8),
    ("Ascraeus Mons", 11.9, -104.1),
    ("Noctis Labyrinthus", -6.9, -101.6),
    ("Planum Australe", -78.0, 160.0),
    ("Aeolis", -3.0, 145.0),
    ("Xanthe Terra", 2.0, -45.0),
]


def info(name, map_id, key, display, nations, layer_id, description, shown):
    path = ASSETS / name / "info.json"
    data = {
        "$schema": "../../../info.schema.json",
        "id": map_id,
        "name": display,
        "translation_key": f"map.{key}",
        "display_name": shown,
        "categories": ["featured", "cosmic"],
        "author": "Frente Orbital",
        "description": description,
        "featured_rank": 3 if name == "lunafrente" else 4,
        "layers": [
            {"id": layer_id, "placement": "land", "alpha": 0.92, "nukeable": True}
        ],
        "nations": [
            {"coordinates": pixel(lat, lon), "flag": "", "name": n}
            for n, lat, lon in nations
        ],
    }
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def thumbnails() -> None:
    """Thumbnails from the real colour, with the impassable ground dimmed."""
    for name, layer in (("lunafrente", "lunaroc"), ("martefrente", "marsviking")):
        out = ROOT / "resources" / "maps" / name / "thumbnail.webp"
        old = cv2.imread(str(out), cv2.IMREAD_UNCHANGED)
        h, w = old.shape[:2]
        col = cv2.imread(str(ASSETS / name / f"{layer}.png"), cv2.IMREAD_COLOR)
        col = cv2.resize(col, (w, h), interpolation=cv2.INTER_AREA)
        ter = cv2.imread(str(ASSETS / name / "image.png"), cv2.IMREAD_UNCHANGED)
        blocked = cv2.resize(
            (ter[..., :3].max(axis=2) == 0).astype(np.uint8) * 255,
            (w, h),
            interpolation=cv2.INTER_AREA,
        )
        col = (col * (1 - blocked[..., None] / 255 * 0.5)).astype(np.uint8)
        bgra = cv2.cvtColor(col, cv2.COLOR_BGR2BGRA)
        cv2.imwrite(str(out), bgra, [cv2.IMWRITE_WEBP_QUALITY, 85])
        print(f"wrote {out}")


def main() -> None:
    if sys.argv[1] == "--thumbnails":
        thumbnails()
        return
    src = Path(sys.argv[1])
    moon(src)
    mars(src)
    info(
        "lunafrente",
        "LunaFrente",
        "lunafrente",
        "Luna Frente",
        MOON_NATIONS,
        "lunaroc",
        "The real Moon from LRO (LOLA elevation, LROC colour). Low gravity,"
        " no air and no seas: meteors, moonquakes and helium-3. In testing.",
        "The Moon",
    )
    info(
        "martefrente",
        "MarteFrente",
        "martefrente",
        "Marte Frente",
        MARS_NATIONS,
        "marsviking",
        "The real Mars from MGS MOLA elevation and the Viking colour mosaic."
        " Dust storms, marsquakes and thin air. In testing.",
        "Mars",
    )


if __name__ == "__main__":
    main()
