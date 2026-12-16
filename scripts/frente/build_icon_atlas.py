#!/usr/bin/env python3
"""Append the Frente Orbital structure icons (Airport, Military Base,
Railgun, Pulse Shield, and the aliens' spire and beam tower) to
resources/atlases/icon-atlas.png (64px white icons, one column each).

Needs rsvg-convert. Usage: python3 scripts/frente/build_icon_atlas.py
"""
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
ATLAS = ROOT / "resources" / "atlases" / "icon-atlas.png"
ORIGINAL = ROOT / "scripts" / "frente" / "icon-atlas.original.png"
CELL = 64
ICON = 42
EXTRA = [
    "AirportIconWhite.svg",
    "MilitaryBaseIconWhite.svg",
    "RailgunIconWhite.svg",
    "PulseShieldIconWhite.svg",
    "AlienSpireIconWhite.svg",
    "AlienBeamIconWhite.svg",
]


def main() -> None:
    src = Image.open(ORIGINAL if ORIGINAL.exists() else ATLAS).convert("RGBA")
    if not ORIGINAL.exists():
        src.save(ORIGINAL)
    cols = src.width // CELL
    out = Image.new("RGBA", ((cols + len(EXTRA)) * CELL, CELL))
    out.paste(src, (0, 0))
    with tempfile.TemporaryDirectory() as tmp:
        for i, name in enumerate(EXTRA):
            png = Path(tmp) / f"{i}.png"
            subprocess.run(
                [
                    "rsvg-convert",
                    "-w",
                    str(ICON),
                    "-h",
                    str(ICON),
                    str(ROOT / "resources" / "images" / name),
                    "-o",
                    str(png),
                ],
                check=True,
            )
            icon = Image.open(png).convert("RGBA")
            off = (CELL - ICON) // 2
            out.alpha_composite(icon, ((cols + i) * CELL + off, off))
    out.save(ATLAS)
    print(f"wrote {ATLAS} ({out.width}x{out.height})")


if __name__ == "__main__":
    main()
