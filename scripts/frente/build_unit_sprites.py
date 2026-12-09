#!/usr/bin/env python3
"""Rebuild resources/atlases/unit-atlas.png for Frente Orbital.

The atlas is a strip of 13x13 grayscale cells that the unit shader colours
by band:  L = 180 (territory colour), M = 130 (mid), C = 100 (centre accent),
D = 70 (border colour), '.' = transparent.

Ships and planes are drawn pointing RIGHT (+x); the shader rotates
them to their heading. Columns 0-11 keep the upstream order (the ship columns
are redrawn as real ship silhouettes); new units are appended after them.

Usage: python3 scripts/frente/build_unit_sprites.py
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
ATLAS = ROOT / "resources" / "atlases" / "unit-atlas.png"
ORIGINAL = ROOT / "scripts" / "frente" / "unit-atlas.original.png"
CELL = 13
BANDS = {"L": 180, "M": 130, "C": 100, "D": 70}

TRANSPORT = [
    ".DDDDDD..",
    "DLLLLLLD.",
    "DLDLDLLLD",
    "DLLLLLLD.",
    ".DDDDDD..",
]

# Container ship (smaller than an aircraft carrier): rows of containers,
# bridge (C) at the stern.
TRADE_SHIP = [
    "DDDDDDDD..",
    "DCMLMLMLD.",
    "DCLMLMLMLD",
    "DCMLMLMLD.",
    "DDDDDDDD..",
]

WARSHIP = [
    "..DDDDDDD....",
    ".DLLLLLLLDD..",
    "DLLLDDDLLLLD.",
    "DLCCDCDLLLLLD",
    "DLLLDDDLLLLD.",
    ".DLLLLLLLDD..",
    "..DDDDDDD....",
]

# Airliner: long fuselage, swept wings, small tailplane.
CARGO_PLANE = [
    "....DD.......",
    "....DMD......",
    ".....DMD.....",
    "D.....DMD....",
    "DD.DDDDMMDDD.",
    "DMMMMMMMMMMMD",
    "DD.DDDDMMDDD.",
    "D.....DMD....",
    ".....DMD.....",
    "....DMD......",
    "....DD.......",
]

# F-35 Lightning II seen from above: chined nose, trapezoid wings, twin
# tailplanes; C marks the canopy.
FIGHTER = [
    "....DD.......",
    "....DLD......",
    "D...DLLD.....",
    "DD..DLLLDD...",
    "DLDDDLLLLLDD.",
    "DLLLLLLLLCCLD",
    "DLDDDLLLLLDD.",
    "DD..DLLLDD...",
    "D...DLLD.....",
    "....DLD......",
    "....DD.......",
]

# Aircraft carrier seen from above: angled landing deck (D diagonal),
# parked jets (M) and the island (C) on the starboard side. The widest and
# longest sprite; UnitPass also draws it 1.9x bigger than other units.
AIRCRAFT_CARRIER = [
    "..DDDDDD.....",
    "DDLLLLLDD....",
    "DLDLMLLLLDDD.",
    "DLLDLLMLLLLLD",
    "DLMLDLLLLMLLD",
    "DLLLLDLLLLLLD",
    "DLMLMLDLLMLLD",
    "DLLLLLLLDCCLD",
    "DDDDDDDDDCCD.",
    "..........DD.",
]

# Railgun slug: a bright elongated bolt.
RAILGUN_SHOT = [
    "..MMLLLL.",
    "MMLLLCCCL",
    "..MMLLLL.",
]


# Submarine seen from above: a long cigar hull, the sail (C) forward of
# centre and a cross-shaped stern.
SUBMARINE = [
    "D..DDDDDDD...",
    "DDDLLLLLLLDD.",
    "DMLLLLCCLLLLD",
    "DDDLLLLLLLDD.",
    "D..DDDDDDD...",
]

# Alien flying saucer: a round hull, a ring of lights (M) and the dome (C).
ALIEN_SHIP = [
    "....DDDDD....",
    "..DDLLLLLDD..",
    ".DLLMLLLMLLD.",
    "DLLLLCCCLLLLD",
    "DLMLLCCCLLMLD",
    "DLLLLCCCLLLLD",
    ".DLLMLLLMLLD.",
    "..DDLLLLLDD..",
    "....DDDDD....",
]


def stamp(img: Image.Image, col: int, art: list[str]) -> None:
    h = len(art)
    w = len(art[0])
    assert all(len(r) == w for r in art), art
    assert w <= CELL and h <= CELL
    ox = col * CELL + (CELL - w) // 2
    oy = (CELL - h) // 2
    px = img.load()
    for y in range(CELL):
        for x in range(CELL):
            px[col * CELL + x, y] = (0, 0, 0, 0)
    for y, row in enumerate(art):
        for x, ch in enumerate(row):
            if ch == ".":
                continue
            g = BANDS[ch]
            px[ox + x, oy + y] = (g, g, g, 255)


def main() -> None:
    src = Image.open(ORIGINAL if ORIGINAL.exists() else ATLAS).convert("RGBA")
    if not ORIGINAL.exists():
        src.save(ORIGINAL)
    upstream_cols = src.width // CELL  # 12
    extra = [
        CARGO_PLANE,
        FIGHTER,
        AIRCRAFT_CARRIER,
        RAILGUN_SHOT,
        SUBMARINE,
        ALIEN_SHIP,
    ]
    out = Image.new("RGBA", ((upstream_cols + len(extra)) * CELL, CELL))
    out.paste(src.crop((0, 0, upstream_cols * CELL, CELL)), (0, 0))
    stamp(out, 0, TRANSPORT)
    stamp(out, 1, TRADE_SHIP)
    stamp(out, 2, WARSHIP)
    for i, art in enumerate(extra):
        stamp(out, upstream_cols + i, art)
    out.save(ATLAS)
    print(f"wrote {ATLAS} ({out.width}x{out.height})")


if __name__ == "__main__":
    main()
