/**
 * The single buildings cities are made of. One model unit is BUILDING_UNIT
 * tiles, so a cottage is about 0.7 tiles long. Fronts look towards -y. Every
 * building brings foundations that reach down the slope it stands on.
 */

import type { Mesh, RGB } from "./MeshBuilder";
import { MAT, MeshBuilder, seeded } from "./MeshBuilder";

/** Tiles per model unit. */
export const BUILDING_UNIT = 7;
/** How deep the foundations go, in model units. */
const DEEP = 0.24;

const STONE: RGB = [142, 134, 122];
const STEEL: RGB = [150, 156, 162];
const DARK: RGB = [52, 56, 62];
const WHITE: RGB = [234, 232, 226];
const RED: RGB = [186, 48, 40];
const LAMP: RGB = [255, 206, 138];

const WALLS: RGB[] = [
  [226, 216, 198],
  [208, 188, 164],
  [232, 228, 220],
  [198, 166, 140],
  [206, 206, 200],
];
const ROOFS: RGB[] = [
  [138, 84, 66],
  [116, 74, 62],
  [98, 92, 90],
  [124, 104, 86],
  [92, 98, 104],
];
const BRICK: RGB[] = [
  [186, 132, 104],
  [208, 190, 162],
  [168, 110, 88],
  [218, 212, 200],
  [178, 176, 170],
];
const GLASS: RGB[] = [
  [98, 132, 158],
  [122, 148, 162],
  [84, 106, 132],
  [150, 160, 166],
  [132, 120, 102],
  [78, 122, 134],
];

function footing(b: MeshBuilder, sx: number, sy: number, x = 0, y = 0): void {
  b.box(x, y, -DEEP, sx * 1.04, sy * 1.04, DEEP + 0.003, STONE, MAT.concrete);
}

/** A cottage or villa: gabled, some with a wing, a porch and a chimney. */
function house(b: MeshBuilder, v: number): void {
  const wall = WALLS[v % WALLS.length];
  const roof = ROOFS[(v * 2 + 1) % ROOFS.length];
  const w = 0.096 + 0.008 * (v % 3);
  const d = 0.068 + 0.005 * (v % 2);
  const h = v % 3 === 2 ? 0.056 : 0.036;
  footing(b, w, d);
  b.box(0, 0, 0, w, d, h, wall, MAT.windows);
  b.gable(0, 0, h, w * 1.12, d * 1.22, 0.034, roof, wall);
  b.box(w * 0.28, d * 0.18, h, 0.011, 0.011, 0.042, [140, 92, 76]);
  if (v % 2 === 1) {
    footing(b, 0.05, 0.05, -w * 0.2, -d * 0.62);
    b.box(-w * 0.2, -d * 0.62, 0, 0.05, 0.05, h * 0.86, wall, MAT.windows);
    b.gable(
      -w * 0.2,
      -d * 0.62,
      h * 0.86,
      0.06,
      0.058,
      0.026,
      roof,
      wall,
      MAT.matte,
      Math.PI / 2,
    );
  } else {
    b.box(w * 0.1, -d * 0.58, 0.021, 0.034, 0.016, 0.004, roof);
    b.box(w * 0.1, -d * 0.51, 0.002, 0.012, 0.003, 0.019, [92, 62, 48]);
  }
}

/** A terrace or small block of flats with a pitched or flat roof. */
function flat(b: MeshBuilder, v: number): void {
  const wall = BRICK[v % BRICK.length];
  const w = 0.13;
  const d = 0.084;
  const h = 0.072 + 0.021 * (v % 3);
  footing(b, w, d);
  b.box(0, 0, 0, w, d, h, wall, MAT.windows);
  b.box(0, 0, 0, w * 1.02, d * 1.02, 0.018, [120, 112, 104], MAT.windows);
  if (v % 2 === 0) {
    b.gable(0, 0, h, w * 1.05, d * 1.12, 0.032, ROOFS[v % ROOFS.length], wall);
    for (const x of [-0.035, 0.03]) {
      b.box(x, 0.012, h + 0.012, 0.012, 0.012, 0.034, [134, 90, 74]);
    }
  } else {
    b.box(0, 0, h, w * 1.03, d * 1.03, 0.006, [206, 200, 188]);
    b.box(0, 0, h + 0.006, w * 0.94, d * 0.92, 0.001, [112, 110, 106]);
    b.box(0.03, 0.01, h + 0.006, 0.03, 0.024, 0.018, wall, MAT.matte);
    b.box(-0.035, -0.008, h + 0.006, 0.02, 0.02, 0.01, STEEL, MAT.metal);
  }
}

/** An office or apartment block, some with a step or a courtyard wing. */
function block(b: MeshBuilder, v: number): void {
  const col = v % 2 === 0 ? BRICK[(v + 1) % BRICK.length] : GLASS[v];
  const h = 0.13 + 0.026 * v;
  const w = 0.138;
  const d = 0.112;
  const roof: RGB = [124, 122, 118];
  footing(b, w, d);
  b.box(0, 0, 0, w * 1.02, d * 1.02, 0.021, [96, 100, 104], MAT.windows);
  if (v % 3 === 1) {
    b.box(-0.025, 0, 0, w * 0.62, d, h, col, MAT.windows, { roof });
    b.box(0.043, 0, 0, w * 0.38, d, h * 0.68, col, MAT.windows, {
      roof: [98, 124, 76],
      roofMat: MAT.foliage,
    });
  } else {
    b.box(0, 0, 0, w, d, h, col, MAT.windows, { roof });
    b.box(0, 0, h, w * 1.02, d * 1.02, 0.005, [214, 208, 196]);
    b.box(0, 0, h + 0.005, w * 0.95, d * 0.94, 0.001, roof);
  }
  b.box(-0.03, 0.016, h, 0.036, 0.03, 0.022, STEEL, MAT.ribbed);
  b.cyl(0.0, -0.022, h, 0.009, 0.009, 0.02, [150, 110, 82], MAT.matte, 6);
}

/** A tower; `v` picks shape and height, tallest last. */
function tower(b: MeshBuilder, v: number): void {
  const col = GLASS[(v * 5 + 2) % GLASS.length];
  const h = 0.29 + 0.088 * v;
  const s = 0.118 + 0.004 * (v % 3);
  footing(b, s * 1.12, s * 1.12);
  b.box(0, 0, 0, s * 1.16, s * 1.16, 0.034, [196, 194, 188], MAT.windows, {
    roof: [150, 150, 146],
  });
  const beacon = (x: number, y: number, z: number, up: number) => {
    b.cyl(x, y, z, 0.004, 0.0015, up, STEEL, MAT.metal, 5);
    b.box(x, y, z + up, 0.006, 0.006, 0.006, RED, MAT.blink);
  };
  if (v % 3 === 0) {
    // Set-backs.
    b.box(0, 0, 0, s, s, h * 0.6, col, MAT.windows);
    b.box(0, 0, h * 0.6, s * 0.78, s * 0.78, h * 0.25, col, MAT.windows);
    b.box(0, 0, h * 0.85, s * 0.5, s * 0.5, h * 0.15, col, MAT.windows);
    b.box(0, 0, h * 0.6, s * 0.8, s * 0.8, 0.004, WHITE, MAT.trim);
    beacon(0, 0, h, 0.07);
  } else if (v % 3 === 1) {
    // A shaft that narrows, with a crown lit at night.
    b.box(0, 0, 0, s, s, h, col, MAT.windows, { taper: 0.76 });
    b.box(0, 0, h, s * 0.74, s * 0.74, 0.012, [236, 214, 170], MAT.lamp);
    b.box(0, 0, h + 0.012, s * 0.46, s * 0.46, 0.022, STEEL, MAT.metal);
    beacon(s * 0.18, 0, h + 0.03, 0.05);
  } else {
    b.cyl(0, 0, 0, s * 0.54, s * 0.52, h, col, MAT.windows, 14, DARK);
    b.cyl(0, 0, h, s * 0.4, s * 0.36, 0.02, STEEL, MAT.metal, 12);
    b.cyl(0, 0, h * 0.97, s * 0.55, s * 0.55, 0.006, WHITE, MAT.trim, 14);
    beacon(0, 0, h + 0.02, 0.035);
  }
}

function church(b: MeshBuilder): void {
  const wall: RGB = [232, 226, 210];
  footing(b, 0.15, 0.075, 0.01);
  footing(b, 0.05, 0.05, -0.085);
  b.box(0.01, 0, 0, 0.14, 0.066, 0.062, wall, MAT.windows);
  b.gable(0.01, 0, 0.062, 0.15, 0.078, 0.046, [112, 90, 82], wall);
  b.box(-0.082, 0, 0, 0.046, 0.046, 0.135, wall);
  b.box(-0.082, 0, 0.1, 0.048, 0.02, 0.02, LAMP, MAT.lamp);
  b.box(-0.082, 0, 0.135, 0.052, 0.052, 0.085, [92, 88, 94], MAT.matte, {
    taper: 0.02,
  });
}

/** The town hall: a colonnade, a dome and the owner's flag. */
function hall(b: MeshBuilder): void {
  const wall: RGB = [226, 218, 200];
  footing(b, 0.17, 0.11);
  b.box(0, 0, 0, 0.17, 0.12, 0.01, [204, 198, 186], MAT.concrete);
  b.box(0, 0.008, 0.01, 0.15, 0.08, 0.058, wall, MAT.windows);
  b.box(0, 0.008, 0.068, 0.158, 0.088, 0.006, [212, 206, 192]);
  for (let i = 0; i < 6; i++) {
    const x = -0.045 + i * 0.018;
    b.cyl(x, -0.044, 0.01, 0.0036, 0.0032, 0.046, WHITE, MAT.matte, 6);
  }
  b.gable(0, -0.044, 0.056, 0.104, 0.022, 0.022, WHITE);
  b.cyl(0, 0.01, 0.074, 0.026, 0.026, 0.022, wall, MAT.windows, 14);
  b.dome(0, 0.01, 0.096, 0.028, 0.03, [92, 142, 130], MAT.metal, 14);
  b.flag(0.066, 0.02, 0.07, 0.085);
}

/** The metropolis' landmark: the tallest thing in the country. */
function spire(b: MeshBuilder): void {
  footing(b, 0.17, 0.17);
  const col: RGB = [112, 140, 162];
  b.box(0, 0, 0, 0.17, 0.17, 0.04, [204, 200, 190], MAT.windows);
  for (let i = 0; i < 5; i++) {
    const s = 0.13 - i * 0.019;
    const z = 0.04 + i * 0.15;
    const o = { taper: 0.93, yaw: i * 0.16 };
    b.box(0, 0, z, s, s, 0.15, col, MAT.windows, o);
    b.box(0, 0, z + 0.146, s * 0.95, s * 0.95, 0.006, WHITE, MAT.trim, o);
  }
  b.box(0, 0, 0.79, 0.045, 0.045, 0.02, [236, 214, 170], MAT.lamp);
  b.cyl(0, 0, 0.81, 0.012, 0.002, 0.15, STEEL, MAT.metal, 6);
  b.box(0, 0, 0.96, 0.008, 0.008, 0.008, RED, MAT.blink);
}

/** Trees in a garden or a park. */
function grove(b: MeshBuilder, v: number): void {
  const rnd = seeded(700 + v);
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4 + rnd();
    const r = i === 0 ? 0 : 0.03 + rnd() * 0.028;
    b.tree(
      Math.cos(a) * r,
      Math.sin(a) * r,
      -0.012,
      0.05 + rnd() * 0.035,
      v === 1 && i % 2 === 0,
    );
  }
}

/** A street lamp. */
function lamp(b: MeshBuilder): void {
  b.cyl(0, 0, -0.02, 0.0028, 0.002, 0.092, DARK, MAT.metal, 5);
  b.box(0, -0.008, 0.071, 0.004, 0.022, 0.003, DARK, MAT.metal);
  b.box(0, -0.016, 0.066, 0.009, 0.011, 0.005, LAMP, MAT.lamp);
}

const DRAW = {
  house0: (b: MeshBuilder) => house(b, 0),
  house1: (b: MeshBuilder) => house(b, 1),
  house2: (b: MeshBuilder) => house(b, 2),
  house3: (b: MeshBuilder) => house(b, 3),
  house4: (b: MeshBuilder) => house(b, 4),
  flat0: (b: MeshBuilder) => flat(b, 0),
  flat1: (b: MeshBuilder) => flat(b, 1),
  flat2: (b: MeshBuilder) => flat(b, 2),
  flat3: (b: MeshBuilder) => flat(b, 3),
  block0: (b: MeshBuilder) => block(b, 0),
  block1: (b: MeshBuilder) => block(b, 1),
  block2: (b: MeshBuilder) => block(b, 2),
  block3: (b: MeshBuilder) => block(b, 3),
  tower0: (b: MeshBuilder) => tower(b, 0),
  tower1: (b: MeshBuilder) => tower(b, 1),
  tower2: (b: MeshBuilder) => tower(b, 2),
  tower3: (b: MeshBuilder) => tower(b, 3),
  tower4: (b: MeshBuilder) => tower(b, 4),
  tower5: (b: MeshBuilder) => tower(b, 5),
  church,
  hall,
  spire,
  grove0: (b: MeshBuilder) => grove(b, 0),
  grove1: (b: MeshBuilder) => grove(b, 1),
  lamp,
} as const;
export type BuildingModel = keyof typeof DRAW;

/** Add a building to a mesh, where the builder is placed. */
export function drawBuilding(b: MeshBuilder, model: BuildingModel): void {
  DRAW[model](b);
}

export const BUILDING_MODELS = Object.fromEntries(
  (Object.keys(DRAW) as BuildingModel[]).map((name) => [
    name,
    () => {
      const b = new MeshBuilder();
      drawBuilding(b, name);
      return b.build();
    },
  ]),
) as unknown as Readonly<Record<BuildingModel, () => Mesh>>;

/** What goes up on a lot. `urban` as in BuiltLot, `r` the lot's own number. */
export function buildingFor(
  urban: number,
  r: number,
  size: number,
): BuildingModel {
  const pick = (n: number) => Math.floor(((r * 37.7) % 1) * n);
  if ((r * 11.3) % 1 < 0.07) return pick(2) ? "grove0" : "grove1";
  if (urban < 0.3 || size < 0.98) {
    if (urban > 0.62) return `flat${pick(4)}` as BuildingModel;
    return `house${pick(5)}` as BuildingModel;
  }
  if (urban < 0.52) return `flat${pick(4)}` as BuildingModel;
  if (urban < 0.74 || size < 1.08) return `block${pick(4)}` as BuildingModel;
  const tall = Math.floor((urban - 0.74) * 11 + pick(2) + (r - 0.5));
  return `tower${Math.min(5, Math.max(0, tall))}` as BuildingModel;
}
