/**
 * The 3D view's buildings, modelled on real ones: a container port with its
 * quay cranes, a Patriot-style air-defence battery, an underground missile
 * silo with its hatch open, an airport with its runway, tower and terminal…
 * Each stands on a plot 1 unit across with a kerb in the owner's colour.
 */

import { MAT, Material, Mesh, MeshBuilder, RGB, seeded } from "./MeshBuilder";

const ASPHALT: RGB = [66, 68, 72];
const CONCRETE: RGB = [168, 166, 160];
const PALE: RGB = [206, 204, 198];
const GRASS: RGB = [98, 118, 64];
const STEEL: RGB = [150, 156, 162];
const DARK: RGB = [48, 52, 58];
const WHITE: RGB = [232, 234, 236];
const RED: RGB = [186, 48, 40];
const YELLOW: RGB = [226, 178, 44];
const OLIVE: RGB = [96, 102, 70];
const SAND: RGB = [176, 158, 118];
const TILE: RGB = [170, 88, 62];
const LAMP: RGB = [255, 214, 150];

/** The plot: a slab with deep foundations and a kerb in the owner's colour. */
function plot(b: MeshBuilder, ground: RGB, m: Material = MAT.concrete): void {
  b.at(0, 0);
  b.box(0, 0, -0.35, 0.98, 0.98, 0.355, [120, 112, 100], MAT.concrete);
  b.box(0, 0, 0, 0.98, 0.98, 0.008, ground, m);
  const k = 0.018;
  const c: RGB = [240, 240, 240];
  for (const s of [-1, 1]) {
    b.box(0, s * 0.491, -0.02, 1, k, 0.036, c, MAT.team);
    b.box(s * 0.491, 0, -0.02, k, 1, 0.036, c, MAT.team);
  }
}

const Z = 0.008;

function house(b: MeshBuilder, x: number, y: number, yaw: number, k: number) {
  const walls: RGB[] = [
    [226, 216, 196],
    [214, 196, 170],
    [236, 232, 224],
    [198, 170, 140],
  ];
  const i = Math.floor(Math.abs(x * 97 + y * 57) * 10) % walls.length;
  b.at(x, y, Z, yaw, k);
  b.box(0, 0, 0, 0.1, 0.075, 0.05, walls[i], MAT.windows);
  b.gable(0, 0, 0.05, 0.112, 0.088, 0.035, TILE, walls[i]);
  b.box(0.025, 0.018, 0.06, 0.012, 0.012, 0.035, [140, 90, 74]);
  b.at(0, 0);
}

/** An apartment or office block with a parapet and rooftop machinery. */
function block(
  b: MeshBuilder,
  x: number,
  y: number,
  sx: number,
  sy: number,
  h: number,
  col: RGB,
  rnd: () => number,
): void {
  const roof: RGB = [128, 126, 122];
  b.box(x, y, Z, sx, sy, h, col, MAT.windows, { roof });
  b.box(x, y, Z + h, sx * 0.96, sy * 0.96, 0.006, [104, 102, 98]);
  for (let i = 0; i < 2; i++) {
    b.box(
      x + (rnd() - 0.5) * sx * 0.55,
      y + (rnd() - 0.5) * sy * 0.55,
      Z + h,
      sx * 0.24,
      sy * 0.2,
      0.018,
      STEEL,
      MAT.metal,
    );
  }
}

/** A glass tower; `style` picks its crown. */
function tower(
  b: MeshBuilder,
  x: number,
  y: number,
  s: number,
  h: number,
  style: number,
  col: RGB,
): void {
  b.box(x, y, Z, s * 1.3, s * 1.3, 0.05, PALE, MAT.windows, { roof: CONCRETE });
  if (style === 0) {
    // Set-backs, like an art-deco skyscraper.
    b.box(x, y, Z, s, s, h * 0.62, col, MAT.windows);
    b.box(x, y, Z + h * 0.62, s * 0.74, s * 0.74, h * 0.22, col, MAT.windows);
    b.box(x, y, Z + h * 0.84, s * 0.46, s * 0.46, h * 0.1, col, MAT.windows);
    b.cyl(x, y, Z + h * 0.94, 0.008, 0.001, h * 0.18, STEEL, MAT.metal, 5);
    b.box(x, y, Z + h * 1.1, 0.008, 0.008, 0.008, RED, MAT.blink);
  } else if (style === 1) {
    // A tapering glass shaft with a slanted top.
    b.box(x, y, Z, s, s, h, col, MAT.windows, { taper: 0.72 });
    b.box(x, y, Z + h, s * 0.5, s * 0.5, 0.03, STEEL, MAT.metal);
    b.cyl(x + s * 0.2, y, Z + h, 0.005, 0.002, 0.1, STEEL, MAT.metal, 5);
    b.box(x + s * 0.2, y, Z + h + 0.1, 0.008, 0.008, 0.008, RED, MAT.blink);
  } else if (style === 2) {
    // A round tower.
    b.cyl(x, y, Z, s * 0.52, s * 0.5, h, col, MAT.windows, 14, CONCRETE);
    b.cyl(x, y, Z + h, s * 0.34, s * 0.3, 0.025, STEEL, MAT.metal, 12);
  } else {
    // A plain slab with a helipad.
    b.box(x, y, Z, s, s * 0.78, h, col, MAT.windows, { roof: DARK });
    b.disc(x, y, Z + h + 0.003, s * 0.3, [92, 96, 100], MAT.matte, 12);
    b.box(x, y, Z + h + 0.002, s * 0.24, s * 0.05, 0.003, WHITE);
  }
}

const GLASS: RGB[] = [
  [96, 130, 156],
  [120, 146, 160],
  [84, 104, 128],
  [150, 160, 166],
  [132, 118, 100],
  [74, 118, 130],
];
const MASONRY: RGB[] = [
  [198, 184, 160],
  [184, 150, 120],
  [212, 204, 190],
  [168, 128, 104],
  [188, 190, 188],
  [222, 214, 196],
];

/** How big a city model a level gets: 0 village … 4 metropolis. */
export function cityTier(level: number): number {
  if (level <= 1) return 0;
  if (level <= 3) return 1;
  if (level <= 6) return 2;
  if (level <= 10) return 3;
  return 4;
}

function city(tier: number): Mesh {
  const b = new MeshBuilder();
  const rnd = seeded(1234 + tier * 77);
  if (tier === 0) {
    plot(b, GRASS, MAT.foliage);
    // Two lanes crossing, a church and a dozen houses.
    b.box(0, 0.02, Z - 0.004, 0.96, 0.05, 0.007, [140, 128, 108]);
    b.box(0.06, 0, Z - 0.004, 0.05, 0.96, 0.007, [140, 128, 108]);
    const spots: [number, number, number][] = [
      [-0.36, -0.1, 0],
      [-0.2, -0.1, 0.1],
      [-0.36, 0.14, 0],
      [-0.19, 0.14, 0],
      [-0.05, 0.28, 1.57],
      [0.18, 0.15, 0],
      [0.34, 0.14, 0.1],
      [0.18, 0.34, 1.57],
      [-0.06, -0.24, 1.57],
      [-0.06, -0.4, 1.57],
      [0.34, -0.12, 0],
      [-0.32, 0.36, 0.4],
    ];
    for (const [x, y, a] of spots) house(b, x, y, a, 0.95 + rnd() * 0.3);
    b.at(0.23, -0.27, Z);
    b.box(0.03, 0, 0, 0.17, 0.085, 0.085, [232, 226, 210], MAT.windows);
    b.gable(0.03, 0, 0.085, 0.18, 0.1, 0.06, [112, 92, 84], [232, 226, 210]);
    b.box(-0.085, 0, 0, 0.065, 0.065, 0.19, [232, 226, 210]);
    b.box(-0.085, 0, 0.19, 0.072, 0.072, 0.13, [96, 88, 92], MAT.matte, {
      taper: 0.02,
    });
    b.at(0, 0);
    for (let i = 0; i < 16; i++) {
      const a = rnd() * 6.28;
      const r = 0.3 + rnd() * 0.15;
      b.tree(
        Math.cos(a) * r,
        Math.sin(a) * r,
        Z,
        0.07 + rnd() * 0.05,
        i % 4 === 0,
      );
    }
    b.flag(0.12, 0.09, Z, 0.24);
    return b.build();
  }
  plot(b, ASPHALT, MAT.matte);
  const n = tier === 1 ? 4 : 5;
  const cell = 0.92 / n;
  const lot = cell * 0.76;
  const park = tier === 4 ? -1 : Math.floor(rnd() * n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * cell;
      const y = (j - (n - 1) / 2) * cell;
      const d = Math.hypot(x, y) / 0.6;
      // The pavement of the block.
      b.box(x, y, 0, cell * 0.84, cell * 0.84, Z + 0.004, [150, 148, 142]);
      if (j * n + i === park) {
        b.box(x, y, 0, cell * 0.8, cell * 0.8, Z + 0.007, GRASS, MAT.foliage);
        for (let k = 0; k < 6; k++) {
          b.tree(
            x + (rnd() - 0.5) * lot,
            y + (rnd() - 0.5) * lot,
            Z,
            0.07 + rnd() * 0.04,
          );
        }
        continue;
      }
      const near = Math.max(0, 1 - d);
      const r = rnd();
      if (tier === 1) {
        if (r < 0.3 && d > 0.45) {
          house(b, x - lot * 0.24, y - lot * 0.22, 0, 0.8);
          house(b, x + lot * 0.26, y + lot * 0.24, 1.57, 0.8);
          b.tree(x + lot * 0.3, y - lot * 0.3, Z, 0.08);
        } else {
          const h = 0.09 + near * 0.14 + rnd() * 0.05;
          block(
            b,
            x,
            y,
            lot * (0.75 + rnd() * 0.25),
            lot * 0.8,
            h,
            MASONRY[Math.floor(r * 60) % 6],
            rnd,
          );
        }
        continue;
      }
      const tall = tier === 2 ? 0.5 : tier === 3 ? 0.8 : 1.05;
      const p = tier === 2 ? 0.2 : tier === 3 ? 0.42 : 0.62;
      if (near > 0.3 && r < p + near * 0.4) {
        const h = tall * (0.45 + near * 0.75) * (0.75 + rnd() * 0.35);
        tower(
          b,
          x,
          y,
          lot * 0.72,
          h,
          Math.floor(rnd() * 4),
          GLASS[Math.floor(rnd() * 6)],
        );
      } else if (rnd() < 0.55) {
        const h = 0.12 + near * 0.2 + rnd() * 0.08 * tier;
        block(
          b,
          x,
          y,
          lot * 0.92,
          lot * 0.86,
          h,
          MASONRY[Math.floor(rnd() * 6)],
          rnd,
        );
      } else {
        const h1 = 0.1 + rnd() * 0.12 + near * 0.12;
        const h2 = 0.08 + rnd() * 0.1;
        block(
          b,
          x - lot * 0.24,
          y,
          lot * 0.42,
          lot * 0.9,
          h1,
          MASONRY[Math.floor(rnd() * 6)],
          rnd,
        );
        block(
          b,
          x + lot * 0.24,
          y,
          lot * 0.42,
          lot * 0.8,
          h2,
          MASONRY[Math.floor(rnd() * 6)],
          rnd,
        );
      }
    }
  }
  b.flag(0.44, 0.44, Z, 0.26);
  return b.build();
}

/** A stack of shipping containers. */
export function containers(
  b: MeshBuilder,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  l: number,
  rnd: () => number,
): void {
  const paint: RGB[] = [
    [168, 58, 44],
    [44, 88, 140],
    [50, 120, 92],
    [206, 140, 52],
    [142, 146, 150],
    [108, 52, 60],
    [226, 226, 222],
  ];
  const w = l * 0.42;
  const h = l * 0.42;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const top = Math.max(1, nz - Math.floor(rnd() * 2));
      for (let k = 0; k < top; k++) {
        b.box(
          x + (i - (nx - 1) / 2) * l * 1.05,
          y + (j - (ny - 1) / 2) * w * 1.1,
          z + k * h,
          l,
          w,
          h * 0.98,
          paint[Math.floor(rnd() * paint.length)],
          MAT.ribbed,
        );
      }
    }
  }
}

function port(): Mesh {
  const b = new MeshBuilder();
  const rnd = seeded(55);
  plot(b, [146, 146, 144]);
  // The quay runs along the south side, with three ship-to-shore cranes.
  b.box(0, 0.43, Z, 0.96, 0.05, 0.012, [196, 194, 186], MAT.concrete);
  for (const y of [0.4, 0.27])
    b.box(0, y, Z, 0.94, 0.008, 0.006, DARK, MAT.metal);
  for (const x of [-0.3, 0.02, 0.33]) {
    b.at(x, 0.335, Z);
    const c: RGB = [240, 240, 240];
    for (const sx of [-0.05, 0.05]) {
      for (const sy of [-0.065, 0.065]) {
        b.box(sx, sy, 0, 0.014, 0.014, 0.3, c, MAT.team);
      }
      b.box(sx, 0, 0.1, 0.012, 0.13, 0.012, c, MAT.team);
    }
    b.box(0, 0.065, 0.1, 0.1, 0.012, 0.012, c, MAT.team);
    b.box(0, 0, 0.3, 0.12, 0.15, 0.02, c, MAT.team);
    // The boom over the water, held by its stays.
    b.box(0, 0.08, 0.32, 0.03, 0.42, 0.018, WHITE, MAT.metal);
    b.box(0, -0.06, 0.32, 0.05, 0.06, 0.045, STEEL, MAT.windows);
    b.rod([0, 0, 0.32], [0, 0, 0.44], 0.008, 0.006, c, MAT.team);
    b.rod([0, 0, 0.44], [0, 0.27, 0.34], 0.004, 0.004, DARK, MAT.metal, 4);
    b.rod([0, 0, 0.44], [0, -0.12, 0.34], 0.004, 0.004, DARK, MAT.metal, 4);
    b.rod([0, 0.16, 0.32], [0, 0.16, 0.17], 0.002, 0.002, DARK, MAT.metal, 4);
    b.box(0, 0.16, 0.14, 0.03, 0.07, 0.03, [180, 60, 44], MAT.ribbed);
    b.box(0, 0, 0.44, 0.01, 0.01, 0.01, RED, MAT.blink);
    b.at(0, 0);
  }
  containers(b, -0.26, 0.09, Z, 4, 3, 4, 0.1, rnd);
  containers(b, 0.22, 0.09, Z, 3, 3, 3, 0.1, rnd);
  // Warehouses and the harbour office.
  for (const x of [-0.29, 0.06]) {
    b.box(x, -0.26, Z, 0.3, 0.24, 0.1, [188, 192, 194], MAT.ribbed);
    b.gable(
      x,
      -0.26,
      Z + 0.1,
      0.31,
      0.25,
      0.04,
      [120, 130, 138],
      [188, 192, 194],
      MAT.ribbed,
    );
    for (let i = -1; i <= 1; i++) {
      b.box(
        x + i * 0.09,
        -0.135,
        Z,
        0.055,
        0.008,
        0.06,
        [80, 96, 110],
        MAT.ribbed,
      );
    }
  }
  block(b, 0.36, -0.28, 0.14, 0.18, 0.16, MASONRY[2], rnd);
  b.cyl(0.36, -0.42, Z, 0.018, 0.014, 0.26, WHITE, MAT.concrete, 8);
  b.cyl(0.36, -0.42, Z + 0.26, 0.026, 0.026, 0.03, LAMP, MAT.light, 8, RED);
  b.flag(0.45, -0.12, Z, 0.24);
  return b.build();
}

function factory(): Mesh {
  const b = new MeshBuilder();
  plot(b, [124, 122, 116]);
  // The main hall with a saw-tooth roof.
  const wall: RGB = [164, 110, 84];
  b.box(-0.14, 0.13, Z, 0.6, 0.42, 0.13, wall, MAT.windows, { roof: DARK });
  for (let i = 0; i < 5; i++) {
    const x = -0.14 - 0.24 + i * 0.12;
    const y0 = 0.13 - 0.21;
    const y1 = 0.13 + 0.21;
    const z = Z + 0.13;
    const mid = [x, 0.13, z] as const;
    b.quad(
      [x - 0.06, y0, z],
      [x - 0.06, y1, z],
      [x - 0.06, y1, z + 0.055],
      [x - 0.06, y0, z + 0.055],
      mid,
      [150, 190, 206],
      MAT.glass,
    );
    b.quad(
      [x - 0.06, y0, z + 0.055],
      [x - 0.06, y1, z + 0.055],
      [x + 0.06, y1, z],
      [x + 0.06, y0, z],
      mid,
      [106, 112, 118],
      MAT.ribbed,
    );
    b.tri(
      [x - 0.06, y0, z],
      [x + 0.06, y0, z],
      [x - 0.06, y0, z + 0.055],
      mid,
      wall,
      MAT.matte,
    );
    b.tri(
      [x - 0.06, y1, z],
      [x + 0.06, y1, z],
      [x - 0.06, y1, z + 0.055],
      mid,
      wall,
      MAT.matte,
    );
  }
  // Red-and-white chimneys and a cooling tower.
  for (const [x, y, h] of [
    [-0.36, -0.22, 0.52],
    [-0.23, -0.26, 0.44],
  ]) {
    const p: [number, number][] = [];
    for (let i = 0; i <= 6; i++) p.push([0.034 - 0.0022 * i, Z + (h * i) / 6]);
    b.lathe(
      x,
      y,
      p,
      10,
      (i) => (i >= 3 ? (i % 2 ? RED : WHITE) : CONCRETE),
      MAT.concrete,
    );
    b.disc(x, y, Z + h - 0.004, 0.017, [24, 22, 22], MAT.matte, 10);
    b.box(x + 0.022, y, Z + h * 0.96, 0.008, 0.008, 0.008, RED, MAT.blink);
  }
  b.lathe(
    0.3,
    -0.24,
    [
      [0.14, Z],
      [0.115, Z + 0.1],
      [0.092, Z + 0.21],
      [0.09, Z + 0.26],
      [0.098, Z + 0.32],
    ],
    18,
    [196, 194, 188],
    MAT.concrete,
  );
  b.disc(0.3, -0.24, Z + 0.3, 0.093, [58, 60, 62], MAT.matte, 18);
  // Tanks, pipes and a loading yard.
  for (const y of [0.0, 0.13, 0.26]) {
    b.cyl(0.3, y, Z, 0.05, 0.05, 0.12, [208, 210, 208], MAT.metal, 14);
    b.dome(0.3, y, Z + 0.12, 0.05, 0.016, [208, 210, 208], MAT.metal, 14);
    b.rod(
      [0.25, y, Z + 0.09],
      [0.15, y, Z + 0.09],
      0.008,
      0.008,
      STEEL,
      MAT.metal,
    );
  }
  b.rod(
    [0.38, -0.05, Z + 0.05],
    [0.38, 0.32, Z + 0.05],
    0.012,
    0.012,
    YELLOW,
    MAT.metal,
  );
  b.rod(
    [-0.3, -0.24, Z + 0.09],
    [0.2, -0.24, Z + 0.09],
    0.012,
    0.012,
    STEEL,
    MAT.metal,
  );
  b.box(-0.03, -0.24, Z, 0.17, 0.13, 0.11, [150, 156, 160], MAT.ribbed);
  containers(b, -0.24, 0.42, Z, 4, 1, 2, 0.08, seeded(3));
  b.flag(0.44, 0.44, Z, 0.26);
  return b.build();
}

function defensePost(): Mesh {
  const b = new MeshBuilder();
  plot(b, [132, 122, 92], MAT.matte);
  // An earth rampart, a concrete bunker and a howitzer behind sandbags.
  b.lathe(
    0,
    0,
    [
      [0.47, Z],
      [0.42, Z + 0.075],
      [0.37, Z + 0.075],
      [0.33, Z],
    ],
    24,
    [116, 112, 74],
    MAT.foliage,
  );
  b.box(-0.17, -0.12, Z, 0.26, 0.24, 0.1, CONCRETE, MAT.concrete, {
    taper: 0.88,
  });
  b.box(-0.17, -0.12, Z + 0.1, 0.27, 0.25, 0.03, [150, 148, 140], MAT.concrete);
  b.box(-0.17, 0.002, Z + 0.055, 0.17, 0.012, 0.022, [20, 20, 22]);
  b.box(-0.036, -0.12, Z + 0.055, 0.012, 0.15, 0.022, [20, 20, 22]);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    if (a > 2.7 && a < 3.5) continue;
    for (let k = 0; k < 2; k++) {
      b.box(
        0.16 + Math.cos(a) * 0.155,
        0.12 + Math.sin(a) * 0.155,
        Z + k * 0.018,
        0.034,
        0.018,
        0.018,
        SAND,
        MAT.matte,
        { yaw: a + Math.PI / 2 },
      );
    }
  }
  b.at(0.16, 0.12, Z, -0.5);
  b.rod(
    [0, -0.045, 0.028],
    [0, -0.03, 0.028],
    0.028,
    0.028,
    DARK,
    MAT.matte,
    10,
  );
  b.rod([0, 0.03, 0.028], [0, 0.045, 0.028], 0.028, 0.028, DARK, MAT.matte, 10);
  b.box(0, 0, 0.03, 0.07, 0.05, 0.03, OLIVE, MAT.metal);
  b.box(0.025, 0, 0.035, 0.008, 0.1, 0.05, OLIVE, MAT.metal);
  b.rod([-0.03, 0, 0.055], [0.24, 0, 0.13], 0.013, 0.009, OLIVE, MAT.metal, 8);
  b.rod([0.22, 0, 0.124], [0.255, 0, 0.134], 0.014, 0.014, DARK, MAT.metal, 8);
  b.rod(
    [-0.02, 0.015, 0.03],
    [-0.15, 0.06, 0.004],
    0.007,
    0.005,
    OLIVE,
    MAT.metal,
  );
  b.rod(
    [-0.02, -0.015, 0.03],
    [-0.15, -0.06, 0.004],
    0.007,
    0.005,
    OLIVE,
    MAT.metal,
  );
  b.at(0, 0);
  // A lattice watchtower.
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      b.rod(
        [-0.18 + sx * 0.045, 0.2 + sy * 0.045, Z],
        [-0.18 + sx * 0.03, 0.2 + sy * 0.03, Z + 0.26],
        0.007,
        0.006,
        [120, 96, 66],
      );
    }
  }
  b.box(-0.18, 0.2, Z + 0.26, 0.1, 0.1, 0.045, [136, 110, 76]);
  b.box(-0.18, 0.2, Z + 0.345, 0.115, 0.115, 0.03, [92, 98, 70], MAT.ribbed, {
    taper: 0.3,
  });
  for (const s of [-1, 1])
    b.box(-0.18 + s * 0.042, 0.2, Z + 0.3, 0.008, 0.08, 0.05, [136, 110, 76]);
  b.flag(0.3, -0.26, Z, 0.32);
  return b.build();
}

function samLauncher(): Mesh {
  const b = new MeshBuilder();
  plot(b, [134, 128, 104], MAT.matte);
  // Three truck launchers with raised canisters around a phased-array radar.
  const truck = (x: number, y: number, yaw: number) => {
    b.at(x, y, Z, yaw);
    b.box(0, 0, 0.03, 0.3, 0.085, 0.022, OLIVE, MAT.metal);
    b.box(0.125, 0, 0.05, 0.06, 0.085, 0.06, OLIVE, MAT.metal);
    b.box(0.157, 0, 0.078, 0.004, 0.07, 0.026, [40, 60, 70], MAT.glass);
    for (const wx of [-0.11, -0.06, 0.06, 0.12]) {
      for (const s of [-1, 1]) {
        b.rod(
          [wx, s * 0.032, 0.022],
          [wx, s * 0.046, 0.022],
          0.022,
          0.022,
          [32, 32, 34],
          MAT.matte,
          8,
        );
      }
    }
    // Four canisters, two by two, pointing up and back.
    const up = 0.95;
    const c = Math.cos(up);
    const s = Math.sin(up);
    for (const j of [-0.021, 0.021]) {
      for (const k of [0, 0.041]) {
        const x0 = 0.02 - k * s;
        const z0 = 0.06 + k * c;
        b.rod(
          [x0, j, z0],
          [x0 - 0.2 * c * -1, j, z0 + 0.2 * s],
          0.0195,
          0.0195,
          [122, 126, 96],
          MAT.metal,
          6,
        );
        b.rod(
          [x0 + 0.198 * c, j, z0 + 0.198 * s],
          [x0 + 0.204 * c, j, z0 + 0.204 * s],
          0.0165,
          0.0165,
          [212, 206, 190],
          MAT.matte,
          6,
        );
      }
    }
    b.rod([-0.06, 0, 0.05], [0.07, 0, 0.13], 0.008, 0.008, STEEL, MAT.metal);
    b.at(0, 0);
  };
  truck(-0.24, 0.22, 0.5);
  truck(0.22, 0.24, -0.3);
  truck(0.23, -0.27, -0.1);
  // The radar: a tilted flat panel on its trailer.
  b.at(-0.22, -0.2, Z, 0.4);
  b.box(-0.03, 0, 0.02, 0.22, 0.1, 0.05, OLIVE, MAT.metal);
  b.quad(
    [0.03, -0.085, 0.07],
    [0.03, 0.085, 0.07],
    [-0.03, 0.085, 0.25],
    [-0.03, -0.085, 0.25],
    [-1, 0, 0],
    [186, 190, 184],
    MAT.ribbed,
  );
  b.quad(
    [0.015, -0.085, 0.07],
    [0.015, 0.085, 0.07],
    [-0.045, 0.085, 0.25],
    [-0.045, -0.085, 0.25],
    [1, 0, 0],
    OLIVE,
    MAT.metal,
  );
  b.rod([-0.07, 0, 0.07], [-0.02, 0, 0.18], 0.01, 0.01, STEEL, MAT.metal);
  b.at(0, 0);
  b.box(0.0, -0.02, Z, 0.12, 0.07, 0.06, [120, 124, 92], MAT.ribbed);
  b.cyl(0.03, -0.02, Z + 0.06, 0.004, 0.002, 0.2, STEEL, MAT.metal, 5);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * 6.283;
    b.box(
      Math.cos(a) * 0.45,
      Math.sin(a) * 0.45,
      Z,
      0.09,
      0.03,
      0.035,
      SAND,
      MAT.matte,
      { yaw: a + 1.57, taper: 0.7 },
    );
  }
  b.flag(-0.42, 0.42, Z, 0.26);
  return b.build();
}

function missileSilo(): Mesh {
  const b = new MeshBuilder();
  plot(b, [120, 122, 104], MAT.matte);
  b.disc(0, 0.02, Z + 0.002, 0.34, [158, 156, 150], MAT.concrete, 28);
  // The shaft: a ring collar, the dark hole and the missile's nose in it.
  b.lathe(
    0,
    0.02,
    [
      [0.19, Z],
      [0.18, Z + 0.05],
      [0.125, Z + 0.05],
      [0.12, Z + 0.012],
    ],
    24,
    [186, 184, 176],
    MAT.concrete,
  );
  b.disc(0, 0.02, Z + 0.012, 0.121, [16, 16, 18], MAT.matte, 24);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.283;
    b.box(
      Math.cos(a) * 0.153,
      0.02 + Math.sin(a) * 0.153,
      Z + 0.05,
      0.026,
      0.02,
      0.004,
      i % 2 ? YELLOW : DARK,
      MAT.matte,
      { yaw: a },
    );
  }
  b.lathe(
    0,
    0.02,
    [
      [0.062, Z + 0.01],
      [0.062, Z + 0.07],
      [0.046, Z + 0.12],
      [0.022, Z + 0.165],
      [0, Z + 0.185],
    ],
    16,
    (i) => (i === 0 ? WHITE : i === 1 ? RED : [222, 224, 226]),
    MAT.metal,
  );
  // The blast door, slid open on its rails.
  for (const y of [-0.09, 0.13])
    b.box(0.24, y, Z + 0.004, 0.4, 0.014, 0.01, STEEL, MAT.metal);
  b.box(0.31, 0.02, Z + 0.014, 0.2, 0.3, 0.05, [150, 150, 144], MAT.concrete, {
    taper: 0.92,
  });
  for (let i = -3; i <= 3; i++) {
    b.box(
      0.212,
      0.02 + i * 0.04,
      Z + 0.018,
      0.006,
      0.02,
      0.04,
      i % 2 ? DARK : YELLOW,
    );
  }
  // The control blockhouse, vents and antennas.
  b.box(-0.33, -0.28, Z, 0.24, 0.2, 0.075, CONCRETE, MAT.concrete, {
    taper: 0.94,
  });
  b.box(-0.33, -0.175, Z, 0.05, 0.01, 0.05, DARK, MAT.metal);
  b.box(-0.38, -0.28, Z + 0.075, 0.05, 0.05, 0.025, STEEL, MAT.metal);
  b.cyl(-0.28, -0.31, Z + 0.075, 0.005, 0.002, 0.28, STEEL, MAT.metal, 5);
  b.box(-0.28, -0.31, Z + 0.35, 0.008, 0.008, 0.008, RED, MAT.blink);
  for (const x of [0.1, 0.2, 0.3]) {
    b.cyl(x, -0.34, Z, 0.022, 0.022, 0.05, STEEL, MAT.metal, 10);
    b.dome(x, -0.34, Z + 0.05, 0.03, 0.02, STEEL, MAT.metal, 10);
  }
  b.box(-0.26, 0.33, Z, 0.17, 0.08, 0.05, OLIVE, MAT.ribbed);
  fence(b, 0.45);
  b.flag(-0.4, 0.4, Z, 0.26);
  return b.build();
}

function fence(b: MeshBuilder, r: number): void {
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 6; i++) {
      const t = -r + (i / 6) * 2 * r;
      b.box(t, s * r, Z, 0.006, 0.006, 0.05, STEEL, MAT.metal);
      b.box(s * r, t, Z, 0.006, 0.006, 0.05, STEEL, MAT.metal);
    }
    for (const z of [0.025, 0.046]) {
      b.box(0, s * r, Z + z, 2 * r, 0.002, 0.003, STEEL, MAT.metal);
      b.box(s * r, 0, Z + z, 0.002, 2 * r, 0.003, STEEL, MAT.metal);
    }
  }
}

/** A little airliner, for the apron. */
function parkedJet(
  b: MeshBuilder,
  x: number,
  y: number,
  yaw: number,
  k: number,
) {
  b.at(x, y, Z + 0.09 * k, yaw, k);
  b.body(
    [
      { x: -0.5, ry: 0.006, rz: 0.01, z: 0.035 },
      { x: -0.34, ry: 0.035, rz: 0.04, z: 0.012 },
      { x: -0.2, ry: 0.05, rz: 0.052 },
      { x: 0.36, ry: 0.05, rz: 0.052 },
      { x: 0.46, ry: 0.034, rz: 0.036, z: -0.006 },
      { x: 0.51, ry: 0.004, rz: 0.006, z: -0.014 },
    ],
    10,
    WHITE,
    MAT.metal,
  );
  for (const s of [-1, 1]) {
    b.plate(
      [
        [0.12, s * 0.04, -0.02],
        [-0.18, s * 0.48, 0.01],
        [-0.25, s * 0.48, 0.01],
        [-0.08, s * 0.04, -0.02],
      ],
      [0, 0, 0.012],
      [202, 206, 210],
      MAT.metal,
    );
    b.plate(
      [
        [-0.38, s * 0.02, 0.03],
        [-0.48, s * 0.17, 0.035],
        [-0.52, s * 0.17, 0.035],
        [-0.48, s * 0.02, 0.03],
      ],
      [0, 0, 0.008],
      [202, 206, 210],
      MAT.metal,
    );
    b.rod(
      [-0.08, s * 0.18, -0.035],
      [0.05, s * 0.18, -0.035],
      0.022,
      0.026,
      STEEL,
      MAT.metal,
      8,
    );
  }
  b.plate(
    [
      [-0.32, -0.005, 0.04],
      [-0.46, -0.005, 0.21],
      [-0.53, -0.005, 0.21],
      [-0.48, -0.005, 0.03],
    ],
    [0, 0.01, 0],
    WHITE,
    MAT.team,
  );
  b.at(0, 0);
}

function airport(): Mesh {
  const b = new MeshBuilder();
  plot(b, GRASS, MAT.foliage);
  // The runway with its markings, taxiways and apron.
  b.box(0, 0.33, Z, 0.95, 0.16, 0.004, [58, 60, 64]);
  for (let i = -5; i <= 5; i++)
    b.box(i * 0.072, 0.33, Z + 0.004, 0.036, 0.006, 0.0015, WHITE);
  for (const s of [-1, 1]) {
    for (let i = -3; i <= 3; i++)
      b.box(
        s * 0.445,
        0.33 + i * 0.019,
        Z + 0.004,
        0.035,
        0.009,
        0.0015,
        WHITE,
      );
    b.box(0, 0.33 + s * 0.074, Z + 0.004, 0.94, 0.003, 0.0015, WHITE);
    for (let i = 0; i < 12; i++)
      b.box(
        -0.45 + i * 0.082,
        0.33 + s * 0.084,
        Z,
        0.006,
        0.006,
        0.009,
        LAMP,
        MAT.light,
      );
  }
  for (const x of [-0.36, 0.34])
    b.box(x, 0.18, Z, 0.06, 0.2, 0.004, [70, 72, 76]);
  b.box(0, 0.06, Z, 0.9, 0.17, 0.004, [140, 140, 136], MAT.concrete);
  b.box(0, 0.12, Z + 0.004, 0.86, 0.004, 0.0015, YELLOW);
  // The terminal: a long glass hall under a curved roof.
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI;
    const a1 = ((i + 1) / n) * Math.PI;
    const p = (a: number, x: number) =>
      [x, -0.21 - 0.1 * Math.cos(a), Z + 0.05 + 0.07 * Math.sin(a)] as const;
    b.quad(
      p(a0, -0.4),
      p(a0, 0.2),
      p(a1, 0.2),
      p(a1, -0.4),
      [-0.1, -0.21, Z],
      [214, 218, 220],
      MAT.metal,
    );
  }
  b.box(-0.1, -0.21, Z, 0.58, 0.19, 0.055, [120, 160, 178], MAT.windows, {
    roof: PALE,
  });
  for (const x of [0.2, -0.4])
    b.box(x, -0.21, Z, 0.006, 0.18, 0.1, [120, 160, 178], MAT.glass, {
      taper: 0.6,
    });
  for (const x of [-0.3, -0.1, 0.1])
    b.box(x, -0.08, Z + 0.03, 0.022, 0.1, 0.022, [190, 194, 196], MAT.windows);
  parkedJet(b, -0.23, 0.05, -1.57, 0.17);
  parkedJet(b, -0.03, 0.05, -1.57, 0.17);
  parkedJet(b, 0.17, 0.05, -1.57, 0.17);
  // The control tower.
  b.cyl(0.33, -0.16, Z, 0.028, 0.02, 0.3, PALE, MAT.concrete, 12);
  b.cyl(0.33, -0.16, Z + 0.3, 0.03, 0.052, 0.03, PALE, MAT.concrete, 12);
  b.cyl(
    0.33,
    -0.16,
    Z + 0.33,
    0.05,
    0.056,
    0.036,
    [70, 110, 126],
    MAT.glass,
    12,
    STEEL,
  );
  b.cyl(0.33, -0.16, Z + 0.366, 0.06, 0.05, 0.012, WHITE, MAT.metal, 12);
  b.cyl(0.33, -0.16, Z + 0.378, 0.005, 0.002, 0.08, STEEL, MAT.metal, 5);
  b.box(0.33, -0.16, Z + 0.455, 0.009, 0.009, 0.009, RED, MAT.blink);
  // Hangar and car park.
  hangar(b, 0.34, -0.36, 0.22, 0.17, 0.1, [170, 178, 184]);
  b.box(-0.12, -0.4, Z, 0.5, 0.11, 0.004, ASPHALT);
  const rnd = seeded(8);
  for (let i = 0; i < 26; i++) {
    const c: RGB = [90 + rnd() * 140, 90 + rnd() * 120, 90 + rnd() * 120];
    b.box(
      -0.34 + (i % 13) * 0.036,
      i < 13 ? -0.425 : -0.38,
      Z + 0.004,
      0.014,
      0.026,
      0.011,
      c,
      MAT.metal,
    );
  }
  b.flag(0.45, 0.1, Z, 0.24);
  return b.build();
}

/** A hangar with a barrel roof; its doors face south. */
function hangar(
  b: MeshBuilder,
  x: number,
  y: number,
  w: number,
  d: number,
  h: number,
  col: RGB,
) {
  const n = 10;
  const p = (a: number, yy: number) =>
    [x - (w / 2) * Math.cos(a), yy, Z + h * Math.sin(a)] as const;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI;
    const a1 = ((i + 1) / n) * Math.PI;
    b.quad(
      p(a0, y - d / 2),
      p(a0, y + d / 2),
      p(a1, y + d / 2),
      p(a1, y - d / 2),
      [x, y, Z],
      col,
      MAT.ribbed,
    );
    for (const s of [-1, 1]) {
      b.tri(
        [x, y + (s * d) / 2, Z],
        p(a0, y + (s * d) / 2),
        p(a1, y + (s * d) / 2),
        [x, y, Z],
        [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8],
        MAT.ribbed,
      );
    }
  }
  b.box(
    x,
    y + d / 2 + 0.002,
    Z,
    w * 0.62,
    0.006,
    h * 0.66,
    [52, 58, 64],
    MAT.ribbed,
  );
}

export function tank(
  b: MeshBuilder,
  x: number,
  y: number,
  yaw: number,
  k: number,
) {
  b.at(x, y, Z, yaw, k);
  for (const s of [-1, 1]) {
    b.box(0, s * 0.18, 0.02, 0.62, 0.1, 0.12, [44, 44, 42], MAT.ribbed, {
      taper: 0.92,
    });
  }
  b.box(0, 0, 0.08, 0.66, 0.34, 0.1, OLIVE, MAT.metal, { taper: 0.86 });
  b.box(-0.04, 0, 0.18, 0.32, 0.26, 0.09, OLIVE, MAT.metal, { taper: 0.75 });
  b.rod([0.08, 0, 0.225], [0.6, 0, 0.245], 0.022, 0.018, OLIVE, MAT.metal, 8);
  b.cyl(-0.09, 0.05, 0.27, 0.045, 0.04, 0.02, DARK, MAT.metal, 8);
  b.at(0, 0);
}

function militaryBase(): Mesh {
  const b = new MeshBuilder();
  plot(b, [126, 124, 104], MAT.matte);
  b.box(0.02, 0.08, Z, 0.9, 0.12, 0.003, [112, 110, 102]);
  hangar(b, -0.29, -0.24, 0.27, 0.3, 0.13, [116, 122, 96]);
  hangar(b, 0.02, -0.24, 0.27, 0.3, 0.13, [116, 122, 96]);
  // Barracks.
  for (const x of [0.25, 0.36]) {
    b.box(x, -0.26, Z, 0.075, 0.26, 0.055, [186, 178, 150], MAT.windows);
    b.gable(
      x,
      -0.26,
      Z + 0.055,
      0.27,
      0.088,
      0.03,
      [100, 104, 84],
      [186, 178, 150],
      MAT.ribbed,
      1.57,
    );
  }
  for (let i = 0; i < 4; i++) tank(b, -0.36 + i * 0.12, 0.3, -1.57, 0.14);
  for (let i = 0; i < 3; i++) tank(b, -0.36 + i * 0.12, 0.18 - 0.1, 0, 0.13);
  // The helipad with a helicopter on it.
  b.disc(0.26, 0.29, Z + 0.003, 0.14, [78, 80, 84], MAT.matte, 24);
  b.lathe(
    0.26,
    0.29,
    [
      [0.125, Z + 0.004],
      [0.115, Z + 0.0045],
    ],
    24,
    WHITE,
  );
  for (const s of [-1, 1])
    b.box(0.26 + s * 0.04, 0.29, Z + 0.004, 0.012, 0.09, 0.001, WHITE);
  b.box(0.26, 0.29, Z + 0.004, 0.08, 0.012, 0.001, WHITE);
  b.at(0.26, 0.29, Z + 0.035, 0.6, 0.2);
  b.body(
    [
      { x: -0.62, ry: 0.014, rz: 0.02, z: 0.08 },
      { x: -0.22, ry: 0.035, rz: 0.045, z: 0.06 },
      { x: -0.12, ry: 0.11, rz: 0.13, z: 0.02 },
      { x: 0.16, ry: 0.11, rz: 0.12 },
      { x: 0.3, ry: 0.02, rz: 0.03, z: -0.04 },
    ],
    10,
    OLIVE,
    MAT.metal,
  );
  for (let i = 0; i < 4; i++) {
    const a = 0.5 + i * 1.571;
    b.box(
      Math.cos(a) * 0.28,
      Math.sin(a) * 0.28,
      0.17,
      0.56,
      0.03,
      0.008,
      DARK,
      MAT.matte,
      { yaw: a },
    );
  }
  b.cyl(0, 0, 0.12, 0.02, 0.02, 0.06, STEEL, MAT.metal, 6);
  b.at(0, 0);
  // A watchtower and the radar dome.
  b.cyl(0.42, 0.42, Z, 0.02, 0.016, 0.2, [150, 146, 130], MAT.concrete, 8);
  b.box(0.42, 0.42, Z + 0.2, 0.07, 0.07, 0.05, [90, 120, 126], MAT.glass);
  b.box(0.42, 0.42, Z + 0.25, 0.085, 0.085, 0.02, OLIVE, MAT.ribbed, {
    taper: 0.4,
  });
  b.cyl(0.42, -0.08, Z, 0.035, 0.035, 0.05, PALE, MAT.concrete, 12);
  b.dome(0.42, -0.08, Z + 0.05, 0.05, 0.06, WHITE, MAT.matte, 14);
  fence(b, 0.462);
  b.flag(-0.42, 0.0, Z, 0.36);
  return b.build();
}

function railgun(): Mesh {
  const b = new MeshBuilder();
  plot(b, [150, 150, 146]);
  // Two rows of capacitor banks feed a turret with a long twin-rail barrel.
  b.cyl(0, 0.02, Z, 0.27, 0.25, 0.05, [140, 144, 148], MAT.concrete, 28);
  b.lathe(
    0,
    0.02,
    [
      [0.235, Z + 0.05],
      [0.235, Z + 0.062],
      [0.215, Z + 0.062],
    ],
    28,
    YELLOW,
    MAT.metal,
  );
  b.at(0, 0.02, Z + 0.05, -0.6);
  b.box(-0.03, 0, 0, 0.34, 0.24, 0.12, [104, 114, 124], MAT.metal, {
    taper: 0.74,
  });
  b.box(-0.13, 0, 0.12, 0.09, 0.12, 0.035, DARK, MAT.metal);
  b.box(-0.05, 0.11, 0.05, 0.16, 0.006, 0.03, [230, 230, 230], MAT.team);
  b.box(-0.05, -0.11, 0.05, 0.16, 0.006, 0.03, [230, 230, 230], MAT.team);
  const up = 0.36;
  const c = Math.cos(up);
  const s = Math.sin(up);
  const at = (l: number, y: number, off: number) =>
    [0.02 + l * c - off * s, y, 0.075 + l * s + off * c] as const;
  for (const y of [-0.024, 0.024]) {
    b.rod(
      at(0, y, 0),
      at(0.62, y, 0),
      0.017,
      0.013,
      [70, 78, 88],
      MAT.metal,
      4,
    );
  }
  b.rod(
    at(0.05, 0, 0),
    at(0.6, 0, 0),
    0.006,
    0.006,
    [120, 210, 255],
    MAT.light,
    5,
  );
  for (let i = 0; i < 6; i++) {
    const l = 0.07 + i * 0.09;
    b.rod(
      at(l, 0, 0),
      at(l + 0.022, 0, 0),
      0.044 - i * 0.002,
      0.044 - i * 0.002,
      i % 2 ? STEEL : [184, 116, 62],
      MAT.metal,
      8,
    );
  }
  b.at(0, 0);
  for (const s2 of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = -0.34 + i * 0.17;
      b.cyl(
        x,
        s2 * 0.38 + 0.01,
        Z,
        0.036,
        0.036,
        0.1,
        [196, 200, 204],
        MAT.metal,
        12,
      );
      b.cyl(
        x,
        s2 * 0.38 + 0.01,
        Z + 0.1,
        0.02,
        0.02,
        0.022,
        [184, 116, 62],
        MAT.metal,
        8,
      );
      b.cyl(
        x,
        s2 * 0.38 + 0.01,
        Z + 0.04,
        0.038,
        0.038,
        0.012,
        [120, 210, 255],
        MAT.light,
        12,
      );
    }
    b.rod(
      [-0.34, s2 * 0.38 + 0.01, Z + 0.13],
      [0.34, s2 * 0.38 + 0.01, Z + 0.13],
      0.006,
      0.006,
      DARK,
      MAT.matte,
    );
  }
  b.box(-0.4, 0.02, Z, 0.09, 0.2, 0.08, [170, 174, 172], MAT.windows);
  b.flag(0.44, -0.2, Z, 0.26);
  return b.build();
}

function pulseShield(): Mesh {
  const b = new MeshBuilder();
  plot(b, [152, 154, 156]);
  b.cyl(0, 0, Z, 0.36, 0.34, 0.035, [170, 172, 172], MAT.concrete, 32);
  // A ring of field coils leaning in on the emitter.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283;
    const x = Math.cos(a);
    const y = Math.sin(a);
    b.box(
      x * 0.28,
      y * 0.28,
      Z + 0.035,
      0.07,
      0.05,
      0.05,
      [98, 106, 116],
      MAT.metal,
      { yaw: a },
    );
    b.rod(
      [x * 0.29, y * 0.29, Z + 0.07],
      [x * 0.17, y * 0.17, Z + 0.26],
      0.02,
      0.012,
      [206, 210, 214],
      MAT.metal,
      8,
    );
    b.rod(
      [x * 0.255, y * 0.255, Z + 0.125],
      [x * 0.235, y * 0.235, Z + 0.157],
      0.027,
      0.027,
      [184, 116, 62],
      MAT.metal,
      8,
    );
    b.rod(
      [x * 0.17, y * 0.17, Z + 0.26],
      [x * 0.163, y * 0.163, Z + 0.272],
      0.016,
      0.008,
      [90, 214, 255],
      MAT.light,
      8,
    );
  }
  b.lathe(
    0,
    0,
    [
      [0.1, Z + 0.035],
      [0.075, Z + 0.1],
      [0.045, Z + 0.2],
      [0.04, Z + 0.27],
    ],
    16,
    [120, 128, 138],
    MAT.metal,
  );
  for (const z of [0.12, 0.17, 0.22])
    b.cyl(
      0,
      0,
      Z + z,
      0.075 - z * 0.08,
      0.075 - z * 0.08,
      0.018,
      [184, 116, 62],
      MAT.metal,
      16,
    );
  const ball: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * Math.PI;
    ball.push([0.075 * Math.cos(a), Z + 0.34 + 0.075 * Math.sin(a)]);
  }
  b.lathe(0, 0, ball, 18, [110, 224, 255], MAT.light);
  for (const [x, y] of [
    [-0.4, -0.4],
    [0.4, -0.4],
    [0.4, 0.4],
  ]) {
    b.box(x, y, Z, 0.12, 0.12, 0.08, [190, 192, 190], MAT.windows);
    b.box(x, y, Z + 0.08, 0.07, 0.07, 0.02, STEEL, MAT.metal);
  }
  b.flag(-0.41, 0.41, Z, 0.26);
  return b.build();
}

const HIDE: RGB = [30, 40, 34];
const GLOW: RGB = [120, 255, 90];

/** A pressurised dome: framed glass over a green garden and a few homes. */
function habitat(b: MeshBuilder, x: number, y: number, r: number): void {
  b.cyl(x, y, Z, r * 1.1, r * 1.05, 0.03, PALE, MAT.concrete, 20);
  b.disc(x, y, Z + 0.032, r * 0.98, [84, 122, 62], MAT.foliage, 16);
  const n = Math.max(3, Math.round(r * 26));
  for (let i = 0; i < n; i++) {
    const a = i * 2.4;
    const d = r * 0.7 * Math.sqrt((i + 0.4) / n);
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d;
    const h = r * (0.75 - (0.45 * d) / r) * (0.6 + 0.4 * ((i * 0.37) % 1));
    if (i % 3 === 2) b.tree(px, py, Z + 0.032, r * 0.4);
    else b.box(px, py, Z + 0.032, r * 0.24, r * 0.24, h, WHITE, MAT.windows);
  }
  // The frame: meridians and two rings. The panes are left open to the eye.
  const seg = 8;
  const at = (a: number, t: number) =>
    [
      x + Math.cos(a) * r * Math.cos(t),
      y + Math.sin(a) * r * Math.cos(t),
      Z + 0.03 + r * 0.92 * Math.sin(t),
    ] as const;
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * 6.283;
    const a1 = ((i + 1) / seg) * 6.283;
    for (let j = 0; j < 4; j++) {
      const t0 = (j / 4) * 1.5708;
      const t1 = ((j + 1) / 4) * 1.5708;
      b.rod(at(a, t0), at(a, t1), 0.006, 0.006, WHITE, MAT.metal, 4);
      if (j === 1 || j === 2)
        b.rod(at(a, t0), at(a1, t0), 0.004, 0.004, WHITE, MAT.metal, 4);
    }
  }
  b.cyl(x, y, Z + 0.03 + r * 0.92, 0.02, 0.012, 0.016, STEEL, MAT.metal, 8);
}

/** A row of tilted solar panels. */
function solar(b: MeshBuilder, x: number, y: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const px = x + i * 0.085;
    b.box(px, y, Z, 0.008, 0.008, 0.04, STEEL, MAT.metal);
    b.quad(
      [px - 0.036, y + 0.045, Z + 0.024],
      [px + 0.036, y + 0.045, Z + 0.024],
      [px + 0.036, y - 0.045, Z + 0.072],
      [px - 0.036, y - 0.045, Z + 0.072],
      [px, y, Z],
      [34, 52, 104],
      MAT.glass,
    );
  }
}

/** A pressurised cylinder lying on its cradle. */
function module(b: MeshBuilder, x: number, y: number, yaw: number, l: number) {
  b.at(x, y, Z + 0.045, yaw);
  b.body(
    [
      { x: -l / 2, ry: 0.012, rz: 0.012 },
      { x: -l / 2 + 0.02, ry: 0.042, rz: 0.042 },
      { x: l / 2 - 0.02, ry: 0.042, rz: 0.042 },
      { x: l / 2, ry: 0.012, rz: 0.012 },
    ],
    12,
    WHITE,
    MAT.metal,
  );
  for (const k of [-0.3, 0, 0.3]) {
    b.box(
      k * l,
      0.041,
      -0.008,
      0.022,
      0.006,
      0.016,
      [120, 170, 200],
      MAT.glass,
    );
    b.box(k * l, 0, -0.05, 0.02, 0.09, 0.02, STEEL, MAT.metal);
  }
  b.box(0, 0, 0.038, l * 0.3, 0.03, 0.01, WHITE, MAT.team);
  b.at(0, 0);
}

/** A reusable rocket standing on its legs. */
function starship(b: MeshBuilder, x: number, y: number, h: number): void {
  const r = h * 0.085;
  b.lathe(
    x,
    y,
    [
      [r * 0.7, Z + h * 0.05],
      [r, Z + h * 0.08],
      [r, Z + h * 0.68],
      [r * 0.82, Z + h * 0.82],
      [r * 0.4, Z + h * 0.95],
      [0, Z + h],
    ],
    16,
    (i) => (i === 1 ? [206, 210, 214] : [226, 228, 230]),
    MAT.metal,
  );
  b.cyl(x, y, Z + h * 0.5, r * 1.02, r * 1.02, h * 0.05, WHITE, MAT.team, 16);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.571 + 0.4;
    b.rod(
      [x + Math.cos(a) * r, y + Math.sin(a) * r, Z + h * 0.16],
      [x + Math.cos(a) * r * 2.1, y + Math.sin(a) * r * 2.1, Z],
      0.007,
      0.007,
      DARK,
      MAT.metal,
      5,
    );
  }
}

/** Cities of the Moon and Mars: a colony of domes that grows with its level. */
function colony(tier: number): Mesh {
  const b = new MeshBuilder();
  plot(b, [150, 144, 138]);
  if (tier === 0) {
    habitat(b, -0.13, -0.08, 0.22);
    module(b, 0.22, -0.18, 0.2, 0.26);
    module(b, 0.2, 0.06, -0.1, 0.24);
    b.rod(
      [0.05, -0.08, Z + 0.03],
      [0.14, -0.15, Z + 0.04],
      0.022,
      0.022,
      PALE,
      MAT.ribbed,
    );
    solar(b, -0.38, 0.32, 7);
    b.at(0.32, 0.3, Z);
    b.box(0, 0, 0.02, 0.11, 0.06, 0.03, WHITE, MAT.metal);
    b.at(0, 0);
  } else {
    const big = tier === 1 ? 0.25 : 0.29;
    habitat(b, -0.06, -0.06, big);
    habitat(b, 0.31, -0.29, 0.14);
    habitat(b, -0.35, 0.3, 0.115);
    habitat(b, 0.31, 0.12, tier === 1 ? 0.1 : 0.14);
    b.rod(
      [0.14, -0.17, Z + 0.03],
      [0.2, -0.22, Z + 0.03],
      0.024,
      0.024,
      PALE,
      MAT.ribbed,
    );
    b.rod(
      [0.16, 0.0, Z + 0.03],
      [0.21, 0.06, Z + 0.03],
      0.024,
      0.024,
      PALE,
      MAT.ribbed,
    );
    b.rod(
      [-0.22, 0.14, Z + 0.03],
      [-0.28, 0.21, Z + 0.03],
      0.024,
      0.024,
      PALE,
      MAT.ribbed,
    );
    module(b, -0.38, -0.34, 0, 0.2);
    module(b, -0.1, 0.33, 0, 0.24);
    solar(b, 0.12, 0.4, 4);
    if (tier === 2) {
      starship(b, -0.38, -0.05, 0.5);
      for (const [x, y, h] of [
        [0.1, -0.4, 0.42],
        [-0.08, -0.4, 0.34],
        [0.42, -0.08, 0.36],
      ]) {
        b.cyl(x, y, Z, 0.045, 0.035, h, GLASS[2], MAT.windows, 12, PALE);
        b.dome(x, y, Z + h, 0.036, 0.03, [130, 190, 210], MAT.glass, 10);
      }
    }
  }
  b.cyl(0.44, 0.22, Z, 0.005, 0.003, 0.24, STEEL, MAT.metal, 5);
  b.box(0.44, 0.22, Z + 0.24, 0.01, 0.01, 0.01, RED, MAT.blink);
  b.flag(0.44, 0.44, Z, 0.26);
  return b.build();
}

/** The airport of the Moon and Mars: landing pads and rockets. */
function spaceport(): Mesh {
  const b = new MeshBuilder();
  plot(b, [146, 140, 134]);
  for (const [x, y] of [
    [-0.24, -0.2],
    [0.22, -0.24],
    [-0.2, 0.25],
  ]) {
    b.disc(x, y, Z + 0.003, 0.17, [74, 76, 80], MAT.concrete, 24);
    b.lathe(
      x,
      y,
      [
        [0.15, Z + 0.004],
        [0.138, Z + 0.0045],
      ],
      24,
      YELLOW,
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283;
      b.box(
        x + Math.cos(a) * 0.165,
        y + Math.sin(a) * 0.165,
        Z,
        0.01,
        0.01,
        0.012,
        LAMP,
        MAT.light,
      );
    }
  }
  starship(b, -0.24, -0.2, 0.62);
  starship(b, 0.22, -0.24, 0.5);
  hangar(b, 0.25, 0.14, 0.26, 0.2, 0.12, [186, 190, 194]);
  module(b, 0.24, 0.36, 0, 0.26);
  b.cyl(0.03, 0.06, Z, 0.026, 0.02, 0.24, PALE, MAT.concrete, 12);
  b.cyl(
    0.03,
    0.06,
    Z + 0.24,
    0.045,
    0.05,
    0.04,
    [70, 110, 126],
    MAT.glass,
    12,
    WHITE,
  );
  b.box(0.03, 0.06, Z + 0.29, 0.009, 0.009, 0.02, RED, MAT.blink);
  b.flag(0.44, 0.44, Z, 0.26);
  return b.build();
}

/** The aliens grow theirs: black, ribbed and lit from inside. */
function alienSpire(): Mesh {
  const b = new MeshBuilder();
  b.lathe(
    0,
    0,
    [
      [0.48, -0.3],
      [0.5, 0.0],
      [0.4, 0.05],
      [0.3, 0.06],
    ],
    18,
    HIDE,
    MAT.metal,
  );
  b.lathe(
    0,
    0,
    [
      [0.44, 0.032],
      [0.41, 0.05],
    ],
    18,
    GLOW,
    MAT.light,
  );
  const spike = (x: number, y: number, h: number, r: number, bend: number) => {
    let px = x;
    let py = y;
    let pz = 0;
    for (let i = 0; i < 6; i++) {
      const t = (i + 1) / 6;
      const nx = x * (1 - bend * t * t);
      const ny = y * (1 - bend * t * t);
      const nz = h * t;
      b.rod(
        [px, py, pz],
        [nx, ny, nz],
        r * (1 - i / 6.2),
        r * (1 - (i + 1) / 6.2),
        HIDE,
        MAT.metal,
        7,
      );
      if (i > 0 && i < 5) {
        b.rod(
          [px, py, pz - 0.006],
          [px, py, pz + 0.006],
          r * (1.1 - i / 6.2),
          r * (1.1 - i / 6.2),
          GLOW,
          MAT.light,
          7,
        );
      }
      px = nx;
      py = ny;
      pz = nz;
    }
  };
  spike(0, 0, 1.0, 0.12, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.283 + 0.3;
    spike(
      Math.cos(a) * 0.3,
      Math.sin(a) * 0.3,
      0.42 + (i % 2) * 0.16,
      0.07,
      0.55,
    );
  }
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + 0.1;
    b.dome(
      Math.cos(a) * 0.4,
      Math.sin(a) * 0.4,
      0.03,
      0.05,
      0.06,
      i % 2 ? GLOW : [54, 74, 58],
      i % 2 ? MAT.light : MAT.metal,
      9,
    );
  }
  return b.build();
}

function alienBeam(): Mesh {
  const b = new MeshBuilder();
  b.lathe(
    0,
    0,
    [
      [0.44, -0.3],
      [0.46, 0],
      [0.34, 0.06],
      [0.2, 0.09],
    ],
    16,
    HIDE,
    MAT.metal,
  );
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 6.283;
    const c = Math.cos(a);
    const s = Math.sin(a);
    b.rod(
      [c * 0.36, s * 0.36, 0],
      [c * 0.3, s * 0.3, 0.3],
      0.05,
      0.035,
      HIDE,
      MAT.metal,
      7,
    );
    b.rod(
      [c * 0.3, s * 0.3, 0.3],
      [c * 0.06, s * 0.06, 0.56],
      0.035,
      0.022,
      HIDE,
      MAT.metal,
      7,
    );
    b.rod(
      [c * 0.3, s * 0.3, 0.28],
      [c * 0.3, s * 0.3, 0.31],
      0.042,
      0.042,
      GLOW,
      MAT.light,
      7,
    );
  }
  const eye: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * Math.PI;
    eye.push([0.12 * Math.cos(a), 0.64 + 0.12 * Math.sin(a)]);
  }
  b.lathe(0, 0, eye, 16, GLOW, MAT.light);
  b.lathe(
    0,
    0,
    [
      [0.17, 0.62],
      [0.2, 0.64],
      [0.17, 0.66],
    ],
    20,
    HIDE,
    MAT.metal,
  );
  return b.build();
}

/** What stands around a building while it goes up: crane, cabin, supplies. */
function site(): Mesh {
  const b = new MeshBuilder();
  b.box(0, 0, 0, 0.97, 0.97, 0.022, [138, 116, 86], MAT.matte);
  // Scaffolding along two sides.
  for (let i = 0; i <= 5; i++) {
    const t = -0.4 + i * 0.13;
    b.box(t, 0.41, Z, 0.008, 0.008, 0.22, STEEL, MAT.metal);
    b.box(-0.45, t, Z, 0.008, 0.008, 0.22, STEEL, MAT.metal);
  }
  for (const z of [0.08, 0.15, 0.22]) {
    b.box(-0.075, 0.41, Z + z, 0.66, 0.03, 0.006, [176, 140, 88]);
    b.box(-0.45, -0.075, Z + z, 0.03, 0.66, 0.006, [176, 140, 88]);
  }
  const mast = 0.62;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      b.box(
        0.3 + sx * 0.016,
        -0.26 + sy * 0.016,
        Z,
        0.007,
        0.007,
        mast,
        YELLOW,
        MAT.metal,
      );
    }
  }
  for (let i = 0; i < 12; i++) {
    b.rod(
      [0.284, -0.276, Z + i * 0.05],
      [0.316, -0.244, Z + (i + 1) * 0.05],
      0.003,
      0.003,
      YELLOW,
      MAT.metal,
      4,
    );
  }
  b.at(0.3, -0.26, Z + mast, 2.3);
  b.box(0.19, 0, 0, 0.5, 0.022, 0.02, YELLOW, MAT.metal);
  b.box(-0.12, 0, 0, 0.18, 0.026, 0.02, YELLOW, MAT.metal);
  b.box(-0.18, 0, -0.03, 0.05, 0.04, 0.045, CONCRETE, MAT.concrete);
  b.rod([0, 0, 0.0], [0, 0, 0.09], 0.008, 0.004, YELLOW, MAT.metal);
  b.rod([0, 0, 0.09], [0.36, 0, 0.02], 0.0025, 0.0025, DARK, MAT.metal, 4);
  b.rod([0, 0, 0.09], [-0.18, 0, 0.02], 0.0025, 0.0025, DARK, MAT.metal, 4);
  b.rod([0.3, 0, 0], [0.3, 0, -0.26], 0.002, 0.002, DARK, MAT.metal, 4);
  b.box(0.3, 0, -0.29, 0.09, 0.05, 0.03, STEEL, MAT.metal);
  b.box(0.012, 0.022, -0.02, 0.035, 0.03, 0.035, [120, 160, 176], MAT.glass);
  b.at(0, 0);
  b.box(0.32, 0.3, Z, 0.14, 0.07, 0.06, [214, 170, 60], MAT.windows);
  b.lathe(
    0.1,
    -0.4,
    [
      [0.09, Z],
      [0.03, Z + 0.05],
      [0, Z + 0.06],
    ],
    9,
    [170, 142, 100],
  );
  containers(b, -0.3, -0.42, Z, 2, 1, 1, 0.09, seeded(4));
  b.flag(0.44, 0.44, Z, 0.26);
  return b.build();
}

export const STRUCTURE_MODELS = {
  city0: () => city(0),
  city1: () => city(1),
  city2: () => city(2),
  city3: () => city(3),
  city4: () => city(4),
  port,
  factory,
  defensePost,
  samLauncher,
  missileSilo,
  airport,
  militaryBase,
  railgun,
  pulseShield,
  alienSpire,
  alienBeam,
  site,
  colony0: () => colony(0),
  colony1: () => colony(1),
  colony2: () => colony(2),
  spaceport,
} as const;
export type StructureModel = keyof typeof STRUCTURE_MODELS;
