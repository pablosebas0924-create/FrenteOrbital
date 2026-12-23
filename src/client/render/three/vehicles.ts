/**
 * The 3D view's ships, aircraft, trains and missiles, modelled on real ones.
 * Each is 1 unit long with its nose at +x. Ships float at z = 0; everything
 * that flies is centred on it.
 */

import {
  BodySection,
  MAT,
  Material,
  Mesh,
  MeshBuilder,
  RGB,
  seeded,
} from "./MeshBuilder";
import { containers } from "./structures";

const NAVY: RGB = [128, 138, 148];
const DECK: RGB = [92, 98, 104];
const BOOT: RGB = [112, 40, 34];
const WHITE: RGB = [234, 236, 238];
const DARK: RGB = [40, 44, 50];
const STEEL: RGB = [156, 162, 168];
const GLASS: RGB = [44, 70, 84];
const RED: RGB = [200, 50, 40];
const SKIN: RGB = [132, 141, 150];
const TEAM: RGB = [235, 235, 235];

/** A stripe of the owner's colour down both sides of a hull. */
function stripe(
  b: MeshBuilder,
  x0: number,
  x1: number,
  y: number,
  z: number,
  h: number,
) {
  for (const s of [-1, 1]) {
    b.box((x0 + x1) / 2, s * y, z, x1 - x0, 0.004, h, TEAM, MAT.team);
  }
}

function mast(b: MeshBuilder, x: number, z: number, h: number) {
  b.rod([x - 0.012, 0, z], [x, 0, z + h], 0.008, 0.003, STEEL, MAT.metal, 5);
  b.rod(
    [x + 0.014, 0, z],
    [x, 0, z + h * 0.8],
    0.005,
    0.003,
    STEEL,
    MAT.metal,
    5,
  );
  b.box(x, 0, z + h * 0.55, 0.006, 0.07, 0.006, STEEL, MAT.metal);
  b.box(
    x + 0.004,
    0,
    z + h * 0.72,
    0.012,
    0.045,
    0.014,
    [196, 200, 204],
    MAT.ribbed,
  );
  b.box(x, 0, z + h, 0.007, 0.007, 0.007, RED, MAT.blink);
}

/** A guided-missile destroyer: raked bow, sloped sides, a radar mast. */
function warship(): Mesh {
  const b = new MeshBuilder();
  const grey: RGB = [136, 146, 155];
  b.hull(
    [
      { x: -0.5, deck: 0.054, water: 0.046, top: 0.046 },
      { x: -0.42, deck: 0.061, water: 0.055, top: 0.046 },
      { x: -0.24, deck: 0.066, water: 0.06, top: 0.047 },
      { x: 0.02, deck: 0.067, water: 0.059, top: 0.052 },
      { x: 0.2, deck: 0.06, water: 0.045, top: 0.061 },
      { x: 0.33, deck: 0.044, water: 0.026, top: 0.072 },
      { x: 0.43, deck: 0.023, water: 0.01, top: 0.083 },
      { x: 0.5, deck: 0.002, water: 0.0005, top: 0.093 },
    ],
    NAVY,
    DECK,
    { boot: BOOT, deckMat: MAT.concrete },
  );
  stripe(b, -0.4, -0.08, 0.0655, 0.026, 0.011);
  // The helicopter deck, a helicopter on it, and the hangar.
  b.disc(-0.41, 0, 0.0472, 0.042, [66, 72, 78], MAT.matte, 18);
  b.disc(-0.41, 0, 0.0476, 0.037, WHITE, MAT.matte, 18);
  b.disc(-0.41, 0, 0.048, 0.034, [66, 72, 78], MAT.matte, 18);
  b.box(-0.41, 0, 0.0565, 0.05, 0.016, 0.014, grey, MAT.metal, { taper: 0.8 });
  b.rod([-0.43, 0, 0.066], [-0.468, 0, 0.069], 0.004, 0.002, grey, MAT.metal);
  for (const yaw of [0.5, 2.07]) {
    b.box(-0.405, 0, 0.0735, 0.078, 0.004, 0.0012, DARK, MAT.matte, { yaw });
  }
  b.box(-0.285, 0, 0.046, 0.12, 0.102, 0.042, grey, MAT.metal, {
    taper: 0.88,
  });
  b.box(-0.3425, 0, 0.049, 0.004, 0.056, 0.031, DARK, MAT.ribbed);
  // Boats in their recesses, torpedo tubes, life rafts.
  for (const s of [-1, 1]) {
    b.box(-0.17, s * 0.053, 0.05, 0.05, 0.012, 0.01, [208, 96, 46], MAT.matte, {
      taper: 0.8,
    });
    for (let i = 0; i < 4; i++) {
      b.rod(
        [-0.105 + i * 0.018, s * 0.055, 0.056],
        [-0.095 + i * 0.018, s * 0.055, 0.056],
        0.0045,
        0.0045,
        WHITE,
        MAT.matte,
      );
    }
  }
  // Deckhouse and two funnels with dark caps.
  b.box(-0.13, 0, 0.048, 0.19, 0.088, 0.03, grey, MAT.metal, { taper: 0.93 });
  for (const x of [-0.185, -0.075]) {
    b.box(x, 0, 0.078, 0.062, 0.05, 0.046, NAVY, MAT.metal, { taper: 0.74 });
    b.box(x, 0, 0.124, 0.042, 0.032, 0.007, DARK, MAT.matte);
    for (const y of [-0.008, 0.008])
      b.cyl(x, y, 0.13, 0.006, 0.006, 0.006, [30, 32, 34], MAT.matte, 6);
  }
  // The bridge block leans back on every side, with flat radar faces.
  b.box(0.075, 0, 0.053, 0.17, 0.118, 0.05, grey, MAT.metal, { taper: 0.84 });
  b.box(0.078, 0, 0.103, 0.122, 0.092, 0.032, grey, MAT.metal, { taper: 0.86 });
  b.box(0.082, 0, 0.12, 0.117, 0.086, 0.009, GLASS, MAT.glass, { taper: 0.95 });
  b.box(0.07, 0, 0.135, 0.075, 0.055, 0.014, NAVY, MAT.metal, { taper: 0.8 });
  for (const s of [-1, 1]) {
    b.box(0.131, s * 0.04, 0.07, 0.005, 0.03, 0.03, STEEL, MAT.matte, {
      yaw: s * 0.75,
    });
    b.dome(0.035, s * 0.032, 0.135, 0.011, 0.013, WHITE, MAT.matte, 8);
  }
  mast(b, 0.045, 0.148, 0.105);
  b.rod([-0.02, 0, 0.078], [-0.005, 0, 0.15], 0.006, 0.003, STEEL, MAT.metal);
  // Launch cells fore and aft, the gun, close-in weapons.
  for (const [x, z] of [
    [0.205, 0.062],
    [-0.285, 0.088],
  ]) {
    b.box(x, 0, z, 0.05, 0.05, 0.006, [96, 104, 112], MAT.metal);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        b.box(
          x - 0.018 + i * 0.012,
          -0.018 + j * 0.012,
          z + 0.006,
          0.0095,
          0.0095,
          0.0012,
          [168, 174, 178],
        );
      }
    }
  }
  b.cyl(0.3, 0, 0.068, 0.022, 0.021, 0.004, DARK, MAT.metal, 14);
  b.box(0.298, 0, 0.072, 0.046, 0.032, 0.021, grey, MAT.metal, { taper: 0.62 });
  b.rod([0.312, 0, 0.084], [0.39, 0, 0.094], 0.004, 0.003, DARK, MAT.metal, 6);
  for (const [x, z] of [
    [0.16, 0.103],
    [-0.235, 0.088],
  ]) {
    b.cyl(x, 0, z, 0.009, 0.008, 0.011, WHITE, MAT.matte, 8);
    b.dome(x, 0, z + 0.011, 0.008, 0.009, WHITE, MAT.matte, 8);
    b.rod([x, 0, z + 0.007], [x + 0.022, 0, z + 0.01], 0.002, 0.002, DARK);
  }
  // Rails along the deck edge.
  for (const s of [-1, 1]) {
    b.rod(
      [-0.48, s * 0.054, 0.056],
      [-0.36, s * 0.062, 0.056],
      0.0012,
      0.0012,
      STEEL,
      MAT.metal,
      4,
    );
    b.rod(
      [0.22, s * 0.057, 0.073],
      [0.43, s * 0.022, 0.093],
      0.0012,
      0.0012,
      STEEL,
      MAT.metal,
      4,
    );
  }
  b.flag(-0.488, 0, 0.046, 0.07);
  return b.build();
}

/** A container ship, stacked high. */
function tradeShip(): Mesh {
  const b = new MeshBuilder();
  const hull: RGB = [58, 72, 96];
  b.hull(
    [
      { x: -0.5, deck: 0.078, water: 0.05, top: 0.066 },
      { x: -0.36, deck: 0.086, water: 0.08, top: 0.066 },
      { x: 0.28, deck: 0.086, water: 0.08, top: 0.066 },
      { x: 0.42, deck: 0.058, water: 0.03, top: 0.078 },
      { x: 0.5, deck: 0.004, water: 0.001, top: 0.088 },
    ],
    hull,
    [120, 66, 52],
    { boot: BOOT },
  );
  stripe(b, -0.36, 0.28, 0.0855, 0.036, 0.02);
  const rnd = seeded(77);
  for (let i = 0; i < 6; i++) {
    const n = i === 0 || i === 5 ? 2 : 3 + (i % 2);
    containers(b, -0.2 + i * 0.094, 0, 0.066, 1, 5, n, 0.078, rnd);
  }
  // The bridge castle aft with the funnel.
  b.box(-0.36, 0, 0.066, 0.075, 0.15, 0.11, WHITE, MAT.windows, {
    roof: WHITE,
  });
  b.box(-0.352, 0, 0.176, 0.055, 0.176, 0.02, WHITE, MAT.matte);
  b.box(-0.324, 0, 0.18, 0.004, 0.168, 0.012, GLASS, MAT.glass);
  b.box(-0.43, 0, 0.066, 0.05, 0.05, 0.12, TEAM, MAT.team, { taper: 0.85 });
  b.box(-0.43, 0, 0.186, 0.034, 0.034, 0.008, DARK);
  mast(b, -0.36, 0.196, 0.055);
  b.cyl(0.44, 0, 0.078, 0.005, 0.003, 0.05, WHITE, MAT.metal, 5);
  for (const s of [-1, 1]) {
    b.box(
      -0.36,
      s * 0.082,
      0.1,
      0.045,
      0.014,
      0.014,
      [230, 120, 40],
      MAT.matte,
    );
  }
  return b.build();
}

/** A landing ship: bow ramp, well deck full of vehicles, bridge aft. */
function transport(): Mesh {
  const b = new MeshBuilder();
  const grey: RGB = [116, 124, 118];
  b.hull(
    [
      { x: -0.5, deck: 0.125, water: 0.11, top: 0.06 },
      { x: 0.3, deck: 0.13, water: 0.115, top: 0.06 },
      { x: 0.44, deck: 0.11, water: 0.08, top: 0.075 },
      { x: 0.5, deck: 0.08, water: 0.05, top: 0.085 },
    ],
    grey,
    [82, 86, 84],
    { boot: BOOT, deckMat: MAT.concrete },
  );
  stripe(b, -0.46, 0.28, 0.129, 0.03, 0.02);
  for (const s of [-1, 1])
    b.box(0.02, s * 0.118, 0.06, 0.72, 0.014, 0.05, grey, MAT.metal);
  b.quad(
    [0.48, -0.075, 0.08],
    [0.48, 0.075, 0.08],
    [0.45, 0.075, 0.17],
    [0.45, -0.075, 0.17],
    [0, 0, 0],
    grey,
    MAT.ribbed,
  );
  b.box(-0.38, 0, 0.06, 0.17, 0.21, 0.09, grey, MAT.metal, { taper: 0.94 });
  b.box(-0.37, 0, 0.15, 0.1, 0.16, 0.045, [132, 140, 134], MAT.metal, {
    taper: 0.92,
  });
  b.box(-0.32, 0, 0.168, 0.008, 0.146, 0.016, GLASS, MAT.glass);
  mast(b, -0.38, 0.195, 0.1);
  // Trucks and tanks in the well.
  const olive: RGB = [98, 104, 70];
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) {
      const x = -0.2 + i * 0.155;
      if ((i + s) % 2 === 0) {
        b.box(x, s * 0.052, 0.062, 0.1, 0.055, 0.026, olive, MAT.metal, {
          taper: 0.9,
        });
        b.box(
          x - 0.008,
          s * 0.052,
          0.088,
          0.05,
          0.04,
          0.018,
          olive,
          MAT.metal,
          { taper: 0.8 },
        );
        b.rod(
          [x + 0.01, s * 0.052, 0.098],
          [x + 0.08, s * 0.052, 0.102],
          0.004,
          0.003,
          olive,
          MAT.metal,
          5,
        );
      } else {
        b.box(
          x - 0.012,
          s * 0.052,
          0.068,
          0.085,
          0.05,
          0.045,
          [126, 128, 92],
          MAT.ribbed,
        );
        b.box(
          x + 0.044,
          s * 0.052,
          0.066,
          0.026,
          0.048,
          0.034,
          olive,
          MAT.metal,
        );
      }
    }
  }
  b.flag(-0.49, 0, 0.06, 0.12);
  return b.build();
}

function fighterBody(b: MeshBuilder, col: RGB): void {
  // A stealthy twin-tail strike fighter.
  const s: BodySection[] = [
    { x: -0.42, ry: 0.036, rz: 0.034 },
    { x: -0.2, ry: 0.085, rz: 0.044 },
    { x: 0.06, ry: 0.08, rz: 0.05 },
    { x: 0.26, ry: 0.045, rz: 0.044, z: -0.002 },
    { x: 0.42, ry: 0.018, rz: 0.02, z: -0.008 },
    { x: 0.5, ry: 0.001, rz: 0.001, z: -0.012 },
  ];
  b.body(s, 10, col, MAT.metal);
  b.body(
    [
      { x: 0.02, ry: 0.004, rz: 0.004, z: 0.044 },
      { x: 0.12, ry: 0.024, rz: 0.03, z: 0.042 },
      { x: 0.24, ry: 0.022, rz: 0.026, z: 0.036 },
      { x: 0.33, ry: 0.003, rz: 0.004, z: 0.026 },
    ],
    8,
    [66, 88, 96],
    MAT.glass,
  );
  for (const k of [-1, 1]) {
    b.plate(
      [
        [0.14, k * 0.06, 0],
        [-0.16, k * 0.34, 0],
        [-0.25, k * 0.34, 0],
        [-0.3, k * 0.05, 0],
      ],
      [0, 0, 0.011],
      col,
      MAT.metal,
    );
    b.plate(
      [
        [-0.15, k * 0.335, 0.001],
        [-0.16, k * 0.342, 0.001],
        [-0.245, k * 0.342, 0.001],
        [-0.24, k * 0.25, 0.001],
        [-0.14, k * 0.25, 0.001],
      ],
      [0, 0, 0.0125],
      TEAM,
      MAT.team,
    );
    b.plate(
      [
        [-0.3, k * 0.05, 0],
        [-0.43, k * 0.2, 0],
        [-0.49, k * 0.2, 0],
        [-0.45, k * 0.04, 0],
      ],
      [0, 0, 0.009],
      col,
      MAT.metal,
    );
    b.plate(
      [
        [-0.2, k * 0.06, 0.03],
        [-0.34, k * 0.11, 0.15],
        [-0.41, k * 0.11, 0.15],
        [-0.38, k * 0.06, 0.03],
      ],
      [0, 0.009, 0],
      TEAM,
      MAT.team,
    );
    b.box(0.1, k * 0.075, -0.03, 0.1, 0.03, 0.05, [70, 76, 84], MAT.metal, {
      taper: 0.8,
    });
    b.box(
      -0.2,
      k * 0.338,
      0.0,
      0.02,
      0.012,
      0.01,
      k > 0 ? [80, 255, 120] : [255, 70, 60],
      MAT.light,
    );
  }
  b.rod([-0.42, 0, 0], [-0.47, 0, 0], 0.035, 0.028, DARK, MAT.metal, 10);
  b.rod(
    [-0.468, 0, 0],
    [-0.474, 0, 0],
    0.026,
    0.02,
    [255, 170, 80],
    MAT.light,
    10,
  );
}

function fighter(): Mesh {
  const b = new MeshBuilder();
  fighterBody(b, SKIN);
  return b.build();
}

const FUR: RGB = [134, 92, 58];
const GOLD: RGB = [232, 186, 84];

/** A reindeer at a gallop, its chest at the origin. */
function reindeer(b: MeshBuilder, nose: RGB, m: Material) {
  b.body(
    [
      { x: -0.075, ry: 0.006, rz: 0.008, z: 0.004 },
      { x: -0.06, ry: 0.017, rz: 0.019, z: 0.002 },
      { x: 0, ry: 0.017, rz: 0.021 },
      { x: 0.03, ry: 0.01, rz: 0.014, z: 0.01 },
    ],
    8,
    FUR,
  );
  b.rod([0.018, 0, 0.008], [0.046, 0, 0.05], 0.012, 0.008, FUR);
  b.rod([0.04, 0, 0.052], [0.078, 0, 0.044], 0.011, 0.007, FUR);
  b.box(0.082, 0, 0.038, 0.012, 0.012, 0.012, nose, m);
  b.box(-0.08, 0, 0.008, 0.01, 0.01, 0.014, WHITE);
  for (const s of [-1, 1]) {
    const y = s * 0.012;
    b.rod([0.015, y, -0.008], [0.058, y, -0.034], 0.006, 0.004, FUR);
    b.rod([-0.055, y, -0.008], [-0.098, y, -0.036], 0.006, 0.004, FUR);
    b.rod(
      [0.044, y * 0.5, 0.058],
      [0.034, y * 2.4, 0.098],
      0.0035,
      0.002,
      GOLD,
    );
    b.rod([0.039, y * 1.5, 0.078], [0.06, y * 2.2, 0.1], 0.003, 0.002, GOLD);
  }
}

/**
 * Christmas's freighter: a sleigh in its owner's colour, a sack of presents
 * and four reindeer in pairs, the first with a red nose.
 */
function sleigh(): Mesh {
  const b = new MeshBuilder();
  const red: RGB = [196, 40, 48];
  // The body: a tub with a high back and a curled front.
  b.box(-0.36, 0, -0.035, 0.2, 0.12, 0.045, TEAM, MAT.team, { taper: 1.12 });
  b.box(-0.455, 0, 0.005, 0.03, 0.134, 0.075, TEAM, MAT.team);
  b.rod(
    [-0.262, -0.058, 0.02],
    [-0.262, 0.058, 0.02],
    0.016,
    0.016,
    GOLD,
    MAT.metal,
  );
  for (const s of [-1, 1]) {
    const y = s * 0.055;
    b.rod(
      [-0.49, y, -0.075],
      [-0.25, y, -0.075],
      0.007,
      0.007,
      GOLD,
      MAT.metal,
    );
    b.rod([-0.25, y, -0.075], [-0.2, y, -0.035], 0.007, 0.005, GOLD, MAT.metal);
    b.rod([-0.43, y, -0.075], [-0.42, y, -0.03], 0.005, 0.005, GOLD, MAT.metal);
    b.rod([-0.3, y, -0.075], [-0.31, y, -0.03], 0.005, 0.005, GOLD, MAT.metal);
    // The reins.
    b.rod(
      [-0.26, s * 0.03, 0.03],
      [0.36, s * 0.036, 0.018],
      0.003,
      0.003,
      GOLD,
    );
  }
  // The sack and what doesn't fit in it.
  b.dome(-0.415, 0, 0.005, 0.052, 0.1, [122, 82, 48], MAT.matte, 10);
  b.box(-0.375, 0.035, 0.01, 0.034, 0.034, 0.034, [58, 168, 104], MAT.matte, {
    yaw: 0.4,
  });
  b.box(-0.378, -0.034, 0.01, 0.03, 0.03, 0.04, GOLD, MAT.matte, { yaw: 0.2 });
  // Father Christmas.
  b.dome(-0.312, 0, 0.005, 0.034, 0.066, red, MAT.matte, 10);
  b.dome(-0.308, 0, 0.062, 0.02, 0.026, [240, 205, 178], MAT.matte, 8);
  b.dome(-0.296, 0, 0.05, 0.017, 0.024, WHITE, MAT.matte, 8);
  b.cyl(-0.31, 0, 0.082, 0.022, 0.022, 0.007, WHITE, MAT.matte, 8);
  b.rod([-0.31, 0, 0.087], [-0.34, 0, 0.125], 0.019, 0.004, red);
  b.box(-0.343, 0, 0.122, 0.013, 0.013, 0.013, WHITE);
  // The team.
  for (const [x, lead] of [
    [0.0, false],
    [0.36, true],
  ] as const) {
    for (const s of [-1, 1]) {
      b.at(x + 0.04, s * 0.05);
      const rudolph = lead && s === 1;
      reindeer(
        b,
        rudolph ? [255, 40, 30] : DARK,
        rudolph ? MAT.light : MAT.matte,
      );
    }
  }
  b.at(0, 0);
  return b.build();
}

/** A four-engined freighter. */
function cargoPlane(): Mesh {
  const b = new MeshBuilder();
  b.body(
    [
      { x: -0.5, ry: 0.006, rz: 0.012, z: 0.04 },
      { x: -0.34, ry: 0.034, rz: 0.042, z: 0.018 },
      { x: -0.18, ry: 0.052, rz: 0.058 },
      { x: 0.26, ry: 0.052, rz: 0.058 },
      { x: 0.38, ry: 0.048, rz: 0.06, z: 0.004 },
      { x: 0.46, ry: 0.032, rz: 0.038, z: -0.008 },
      { x: 0.5, ry: 0.004, rz: 0.006, z: -0.018 },
    ],
    14,
    (_, a) => (Math.sin(a) < -0.35 ? [168, 174, 180] : WHITE),
    MAT.metal,
  );
  b.box(0.44, 0, 0.018, 0.022, 0.05, 0.014, GLASS, MAT.glass);
  for (const s of [-1, 1]) {
    b.plate(
      [
        [0.15, s * 0.045, 0.0],
        [-0.13, s * 0.48, 0.035],
        [-0.185, s * 0.48, 0.035],
        [-0.09, s * 0.045, 0.0],
      ],
      [0, 0, 0.013],
      [196, 202, 208],
      MAT.metal,
    );
    b.plate(
      [
        [-0.13, s * 0.478, 0.036],
        [-0.18, s * 0.49, 0.07],
        [-0.2, s * 0.49, 0.07],
        [-0.185, s * 0.478, 0.036],
      ],
      [0, 0.005, 0],
      TEAM,
      MAT.team,
    );
    b.plate(
      [
        [-0.38, s * 0.02, 0.035],
        [-0.47, s * 0.18, 0.045],
        [-0.51, s * 0.18, 0.045],
        [-0.48, s * 0.02, 0.035],
      ],
      [0, 0, 0.008],
      [196, 202, 208],
      MAT.metal,
    );
    for (const y of [0.16, 0.3]) {
      const x = 0.1 - y * 0.62;
      const mark = b.mark();
      b.body(
        [
          { x: x - 0.06, ry: 0.015, rz: 0.015, z: -0.02 },
          { x: x + 0.02, ry: 0.024, rz: 0.024, z: -0.022 },
          { x: x + 0.075, ry: 0.022, rz: 0.022, z: -0.022 },
        ],
        10,
        TEAM,
        MAT.team,
      );
      // Shift the nacelle out to its place under the wing.
      b.shift(mark, 0, s * y, 0);
    }
    b.box(
      -0.155,
      s * 0.482,
      0.035,
      0.014,
      0.008,
      0.01,
      s > 0 ? [80, 255, 120] : [255, 70, 60],
      MAT.light,
    );
  }
  b.plate(
    [
      [-0.32, -0.006, 0.05],
      [-0.45, -0.006, 0.23],
      [-0.52, -0.006, 0.23],
      [-0.47, -0.006, 0.04],
    ],
    [0, 0.012, 0],
    TEAM,
    MAT.team,
  );
  return b.build();
}

/** An aircraft carrier with an angled deck, its island and its air wing. */
function carrier(): Mesh {
  const b = new MeshBuilder();
  b.hull(
    [
      { x: -0.5, deck: 0.085, water: 0.058, top: 0.05 },
      { x: -0.3, deck: 0.092, water: 0.068, top: 0.05 },
      { x: 0.26, deck: 0.092, water: 0.066, top: 0.05 },
      { x: 0.42, deck: 0.07, water: 0.022, top: 0.054 },
      { x: 0.49, deck: 0.052, water: 0.002, top: 0.058 },
    ],
    NAVY,
    DECK,
    { boot: BOOT },
  );
  const deck: RGB = [72, 76, 82];
  const outline = [
    [-0.5, -0.085],
    [-0.42, -0.125],
    [0.02, -0.142],
    [0.16, -0.095],
    [0.47, -0.07],
    [0.5, -0.05],
    [0.5, 0.045],
    [0.45, 0.075],
    [0.22, 0.1],
    [-0.3, 0.11],
    [-0.5, 0.085],
  ].map(([x, y]) => [x, y, 0.056] as const);
  b.plate(outline, [0, 0, 0.012], deck, MAT.concrete);
  const top = 0.0685;
  // Deck markings: the angled landing strip and the bow catapults.
  b.box(-0.17, -0.035, top, 0.62, 0.003, 0.0008, WHITE, MAT.matte, {
    yaw: -0.13,
  });
  b.box(-0.17, -0.105, top, 0.55, 0.003, 0.0008, WHITE, MAT.matte, {
    yaw: -0.13,
  });
  b.box(-0.17, -0.07, top, 0.6, 0.0025, 0.0008, [226, 178, 44], MAT.matte, {
    yaw: -0.13,
  });
  for (const y of [-0.03, 0.03])
    b.box(0.33, y, top, 0.28, 0.003, 0.0008, [200, 200, 196]);
  for (let i = 0; i < 4; i++)
    b.box(-0.36 + i * 0.035, -0.045, top, 0.0015, 0.08, 0.001, DARK);
  b.box(0.02, 0.0, top, 0.09, 0.02, 0.0008, TEAM, MAT.team);
  b.box(-0.44, 0.0, top, 0.05, 0.14, 0.0008, TEAM, MAT.team);
  // The island.
  b.box(-0.02, 0.09, 0.068, 0.13, 0.034, 0.05, [142, 150, 158], MAT.windows, {
    roof: NAVY,
  });
  b.box(-0.01, 0.09, 0.118, 0.09, 0.036, 0.02, [142, 150, 158], MAT.metal);
  b.box(-0.008, 0.088, 0.124, 0.094, 0.04, 0.009, GLASS, MAT.glass);
  b.box(-0.055, 0.09, 0.118, 0.03, 0.03, 0.03, NAVY, MAT.metal, {
    taper: 0.8,
    roof: DARK,
  });
  b.at(-0.0, 0.09);
  mast(b, 0, 0.138, 0.07);
  b.at(0, 0);
  // Jets parked along the edge, one on the catapult.
  const jet = (x: number, y: number, yaw: number) => {
    b.at(x, y, top + 0.007, yaw, 0.075);
    fighterBody(b, SKIN);
    b.at(0, 0);
  };
  for (let i = 0; i < 5; i++) jet(-0.42 + i * 0.062, 0.076, -2.0);
  for (let i = 0; i < 3; i++) jet(0.12 + i * 0.062, 0.072, -2.0);
  // The bow catapult and the angled deck stay clear: planes use them.
  for (let i = 0; i < 2; i++) jet(0.24 + i * 0.07, -0.066, 0.9);
  return b.build();
}

function submarine(): Mesh {
  const b = new MeshBuilder();
  const black: RGB = [54, 60, 66];
  b.body(
    [
      { x: -0.5, ry: 0.006, rz: 0.006, z: -0.004 },
      { x: -0.4, ry: 0.03, rz: 0.03, z: -0.004 },
      { x: -0.24, ry: 0.052, rz: 0.05 },
      { x: 0.32, ry: 0.054, rz: 0.052 },
      { x: 0.43, ry: 0.044, rz: 0.042 },
      { x: 0.49, ry: 0.02, rz: 0.02 },
      { x: 0.502, ry: 0.001, rz: 0.001 },
    ],
    14,
    black,
    MAT.matte,
  );
  b.box(0.0, 0, 0.044, 0.62, 0.036, 0.012, [44, 48, 54], MAT.matte, {
    taper: 0.94,
  });
  b.box(0.16, 0, 0.05, 0.11, 0.028, 0.072, black, MAT.metal, { taper: 0.86 });
  b.box(0.16, 0, 0.098, 0.1, 0.029, 0.012, TEAM, MAT.team, { taper: 0.97 });
  b.plate(
    [
      [0.18, -0.07, 0.092],
      [0.14, -0.07, 0.092],
      [0.14, 0.07, 0.092],
      [0.18, 0.07, 0.092],
    ],
    [0, 0, 0.006],
    black,
    MAT.metal,
  );
  b.cyl(0.17, 0, 0.122, 0.004, 0.003, 0.05, STEEL, MAT.metal, 6);
  b.cyl(0.145, 0, 0.122, 0.0035, 0.002, 0.034, STEEL, MAT.metal, 6);
  b.plate(
    [
      [-0.4, -0.003, 0.01],
      [-0.46, -0.003, 0.085],
      [-0.49, -0.003, 0.085],
      [-0.475, -0.003, 0.01],
    ],
    [0, 0.006, 0],
    black,
    MAT.metal,
  );
  for (const s of [-1, 1]) {
    b.plate(
      [
        [-0.41, s * 0.02, 0],
        [-0.46, s * 0.09, 0],
        [-0.485, s * 0.09, 0],
        [-0.475, s * 0.01, 0],
      ],
      [0, 0, 0.006],
      black,
      MAT.metal,
    );
  }
  for (let i = 0; i < 6; i++) {
    for (const s of [-1, 1])
      b.cyl(
        -0.18 + i * 0.045,
        s * 0.0105,
        0.0555,
        0.008,
        0.008,
        0.002,
        [66, 72, 78],
        MAT.metal,
        8,
      );
  }
  return b.build();
}

/** A ballistic missile standing on its flame; `kind` sets its size. */
function rocket(kind: "atom" | "hydrogen" | "mirv" | "sam"): Mesh {
  const b = new MeshBuilder();
  const r = { atom: 0.055, hydrogen: 0.075, mirv: 0.07, sam: 0.032 }[kind];
  const paint: RGB =
    kind === "atom"
      ? [216, 220, 218]
      : kind === "hydrogen"
        ? [96, 106, 88]
        : kind === "mirv"
          ? [232, 232, 226]
          : [226, 228, 226];
  const nose: BodySection[] =
    kind === "mirv"
      ? [
          { x: 0.24, ry: r, rz: r },
          { x: 0.28, ry: r * 1.22, rz: r * 1.22 },
          { x: 0.4, ry: r * 1.05, rz: r * 1.05 },
          { x: 0.5, ry: 0.002, rz: 0.002 },
        ]
      : [
          { x: 0.26, ry: r, rz: r },
          { x: 0.36, ry: r * 0.78, rz: r * 0.78 },
          { x: 0.45, ry: r * 0.36, rz: r * 0.36 },
          { x: 0.5, ry: 0.002, rz: 0.002 },
        ];
  b.body(
    [
      { x: -0.42, ry: r, rz: r },
      { x: -0.2, ry: r, rz: r },
      { x: -0.17, ry: r, rz: r },
      { x: 0.08, ry: r, rz: r },
      { x: 0.11, ry: r, rz: r },
      nose[0],
    ],
    12,
    (i) => (i === 1 || i === 3 ? DARK : paint),
    (i) => (i === 4 ? MAT.team : MAT.metal),
  );
  b.body(
    nose,
    12,
    kind === "sam"
      ? [186, 60, 44]
      : kind === "hydrogen"
        ? [226, 178, 44]
        : [184, 52, 42],
    MAT.metal,
  );
  b.rod([-0.42, 0, 0], [-0.47, 0, 0], r * 0.6, r * 0.85, DARK, MAT.metal, 10);
  b.rod(
    [-0.468, 0, 0],
    [-0.476, 0, 0],
    r * 0.8,
    r * 0.7,
    [255, 210, 130],
    MAT.light,
    10,
  );
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.283 + 0.785;
    const y = Math.cos(a);
    const z = Math.sin(a);
    const f = kind === "sam" ? 2.6 : 2;
    b.plate(
      [
        [-0.24, y * r * 0.9, z * r * 0.9],
        [-0.36, y * r * f, z * r * f],
        [-0.42, y * r * f, z * r * f],
        [-0.42, y * r * 0.9, z * r * 0.9],
      ],
      [0, -z * 0.006, y * 0.006],
      paint,
      MAT.metal,
    );
  }
  return b.build();
}

/** A re-entry vehicle, glowing from the heat. */
function warhead(): Mesh {
  const b = new MeshBuilder();
  b.body(
    [
      { x: -0.5, ry: 0.2, rz: 0.2 },
      { x: -0.4, ry: 0.21, rz: 0.21 },
      { x: 0.2, ry: 0.1, rz: 0.1 },
      { x: 0.42, ry: 0.035, rz: 0.035 },
      { x: 0.5, ry: 0.004, rz: 0.004 },
    ],
    12,
    (i) => (i >= 2 ? [255, 150, 60] : [60, 56, 54]),
    (i) => (i >= 2 ? MAT.light : MAT.metal),
  );
  return b.build();
}

function shell(): Mesh {
  const b = new MeshBuilder();
  b.body(
    [
      { x: -0.5, ry: 0.02, rz: 0.02 },
      { x: -0.1, ry: 0.1, rz: 0.1 },
      { x: 0.3, ry: 0.12, rz: 0.12 },
      { x: 0.5, ry: 0.01, rz: 0.01 },
    ],
    8,
    [255, 214, 120],
    MAT.light,
  );
  return b.build();
}

function slug(): Mesh {
  const b = new MeshBuilder();
  b.body(
    [
      { x: -0.5, ry: 0.004, rz: 0.004 },
      { x: 0.1, ry: 0.035, rz: 0.035 },
      { x: 0.42, ry: 0.045, rz: 0.045 },
      { x: 0.5, ry: 0.002, rz: 0.002 },
    ],
    8,
    [150, 226, 255],
    MAT.light,
  );
  return b.build();
}

function bogies(b: MeshBuilder, xs: number[]) {
  for (const x of xs) {
    b.box(x, 0, 0.012, 0.2, 0.2, 0.05, DARK, MAT.metal);
    for (const dx of [-0.055, 0.055]) {
      b.rod(
        [x + dx, -0.12, 0.035],
        [x + dx, 0.12, 0.035],
        0.035,
        0.035,
        [58, 58, 60],
        MAT.metal,
        10,
      );
    }
  }
}

/** A diesel-electric locomotive. */
function trainEngine(): Mesh {
  const b = new MeshBuilder();
  bogies(b, [-0.3, 0.3]);
  b.box(0, 0, 0.065, 0.98, 0.25, 0.04, DARK, MAT.metal);
  b.box(-0.12, 0, 0.105, 0.7, 0.2, 0.19, TEAM, MAT.team);
  b.box(-0.12, 0, 0.295, 0.66, 0.14, 0.02, STEEL, MAT.ribbed);
  b.box(0.3, 0, 0.105, 0.17, 0.25, 0.25, TEAM, MAT.team);
  b.box(0.3, 0, 0.25, 0.175, 0.23, 0.06, GLASS, MAT.glass);
  b.box(0.43, 0, 0.105, 0.1, 0.19, 0.12, TEAM, MAT.team, { taper: 0.86 });
  b.box(0.482, 0, 0.19, 0.008, 0.08, 0.03, [255, 240, 200], MAT.light);
  b.box(-0.12, 0, 0.16, 0.702, 0.202, 0.03, WHITE, MAT.matte);
  for (const x of [-0.3, -0.12, 0.05])
    b.cyl(x, 0, 0.315, 0.05, 0.05, 0.012, DARK, MAT.metal, 10);
  return b.build();
}

function trainCarriage(loaded: boolean): Mesh {
  const b = new MeshBuilder();
  bogies(b, [-0.32, 0.32]);
  b.box(0, 0, 0.065, 0.96, 0.24, 0.035, DARK, MAT.metal);
  if (loaded) {
    containers(b, 0, 0, 0.1, 2, 1, 2, 0.45, seeded(5));
  } else {
    b.box(0, 0, 0.1, 0.92, 0.22, 0.17, [126, 78, 58], MAT.ribbed, {
      roof: [40, 38, 36],
    });
  }
  b.box(0, 0.121, 0.07, 0.9, 0.004, 0.024, TEAM, MAT.team);
  b.box(0, -0.121, 0.07, 0.9, 0.004, 0.024, TEAM, MAT.team);
  return b.build();
}

/** The aliens' saucer: a polished lens with a dome and a ring of lights. */
function saucer(): Mesh {
  const b = new MeshBuilder();
  const metal: RGB = [158, 166, 172];
  b.lathe(
    0,
    0,
    [
      [0.12, -0.09],
      [0.26, -0.075],
      [0.46, -0.018],
      [0.5, 0.0],
      [0.46, 0.022],
      [0.3, 0.062],
      [0.19, 0.082],
    ],
    32,
    (i) => (i === 1 || i === 4 ? [128, 136, 144] : metal),
    MAT.metal,
  );
  b.disc(0, 0, -0.088, 0.12, [255, 180, 90], MAT.light, 20);
  b.lathe(
    0,
    0,
    [
      [0.2, -0.0835],
      [0.235, -0.0785],
    ],
    32,
    [255, 150, 60],
    MAT.light,
  );
  b.dome(0, 0, 0.078, 0.18, 0.13, [70, 120, 104], MAT.glass, 20);
  b.lathe(
    0,
    0,
    [
      [0.195, 0.076],
      [0.195, 0.09],
      [0.175, 0.092],
    ],
    24,
    STEEL,
    MAT.metal,
  );
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * 6.283;
    b.dome(
      Math.cos(a) * 0.41,
      Math.sin(a) * 0.41,
      0.031,
      0.018,
      0.014,
      i % 2 ? [255, 160, 60] : [150, 255, 120],
      MAT.light,
      6,
    );
  }
  return b.build();
}

/** Churned water behind a ship: a flat sheet the shader cuts to shape. */
function wake(): Mesh {
  const b = new MeshBuilder();
  const c: RGB = [240, 248, 250];
  const p = [
    [0.55, -0.6],
    [0.55, 0.6],
    [-2.6, 0.6],
    [-2.6, -0.6],
  ].map(([x, y]) => [x, y, 0] as const);
  b.quad(p[0], p[1], p[2], p[3], [0, 0, -1], c, MAT.wake);
  return b.build();
}

/** A cone of light, 1 tall. */
function beam(): Mesh {
  const b = new MeshBuilder();
  b.lathe(
    0,
    0,
    [
      [0.5, 0],
      [0.2, 1],
    ],
    24,
    [130, 255, 140],
    MAT.beam,
  );
  return b.build();
}

/** A force field of radius 1. */
function dome(): Mesh {
  const b = new MeshBuilder();
  b.dome(0, 0, 0, 1, 0.82, [120, 220, 255], MAT.dome, 48);
  return b.build();
}

export const VEHICLE_MODELS = {
  wake,
  beam,
  dome,
  warship,
  tradeShip,
  transport,
  carrier,
  submarine,
  fighter,
  cargoPlane,
  sleigh,
  atomBomb: () => rocket("atom"),
  hydrogenBomb: () => rocket("hydrogen"),
  mirv: () => rocket("mirv"),
  samMissile: () => rocket("sam"),
  warhead,
  shell,
  slug,
  trainEngine,
  trainCarriage: () => trainCarriage(false),
  trainCarriageLoaded: () => trainCarriage(true),
  saucer,
} as const;
export type VehicleModel = keyof typeof VEHICLE_MODELS;
