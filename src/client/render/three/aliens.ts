/**
 * The buildings of the aliens' colonies: grown, not built. Nothing straight
 * and nothing symmetrical; dark hide over ribs, with veins and organs that
 * glow by themselves. Each has a silhouette and a colour of its own: a green
 * maw under ribs (nest), a clutch of orange eggs (incubator), amber stings
 * sunk in the ground (extractor), a red eye on a bent neck (tower), a cyan
 * orb in a cage (shield generator) and a violet spiral (beacon).
 */

import type { Material, Mesh, RGB } from "./MeshBuilder";
import { MAT, MeshBuilder, seeded } from "./MeshBuilder";

const HIDE: RGB = [58, 48, 66];
const SHELL: RGB = [74, 70, 62];
const BONE: RGB = [142, 132, 112];

const GREEN: RGB = [120, 255, 90];
const ORANGE: RGB = [255, 140, 50];
const AMBER: RGB = [255, 200, 60];
const RED: RGB = [255, 60, 70];
const CYAN: RGB = [80, 235, 255];
const VIOLET: RGB = [190, 110, 255];

type P4 = readonly [number, number, number, number];

/** A tapering limb through points (x, y, z, radius). */
function limb(
  b: MeshBuilder,
  p: readonly P4[],
  col: RGB,
  m: Material = MAT.flesh,
  seg = 7,
): void {
  for (let i = 0; i + 1 < p.length; i++) {
    const [x0, y0, z0, r0] = p[i];
    const [x1, y1, z1, r1] = p[i + 1];
    b.rod([x0, y0, z0], [x1, y1, z1], r0, r1, col, m, seg);
  }
}

/** A limb that leaves (x, y, z) towards `a` and curls over. */
function curl(
  b: MeshBuilder,
  from: readonly [number, number, number],
  a: number,
  out: number,
  up: number,
  bend: number,
  r: number,
  col: RGB,
  m: Material = MAT.flesh,
  tip = 0.12,
): readonly [number, number, number] {
  const p: P4[] = [];
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const d = out * Math.sin(t * Math.PI * bend) * (bend > 0.6 ? 1 : t);
    const w = a + 0.5 * t * t;
    p.push([
      from[0] + Math.cos(w) * d,
      from[1] + Math.sin(w) * d,
      from[2] + up * Math.sin((t * Math.PI) / 2),
      r * (1 - t * (1 - tip)),
    ]);
  }
  limb(b, p, col, m);
  const e = p[n];
  return [e[0], e[1], e[2]];
}

/** An organ: an egg-shaped sac. */
function sac(
  b: MeshBuilder,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  col: RGB,
  m: Material = MAT.ichor,
  seg = 12,
): void {
  const p: [number, number][] = [];
  for (let i = 0; i <= 7; i++) {
    const a = -Math.PI / 2 + (i / 7) * Math.PI;
    // Fuller below than above.
    p.push([
      r * Math.cos(a) * (1 - 0.14 * Math.sin(a)),
      z + h / 2 + (h / 2) * Math.sin(a),
    ]);
  }
  b.lathe(x, y, p, seg, col, m);
}

/** Roots all round that reach down whatever slope it grew on. */
function roots(b: MeshBuilder, seed: number, r: number, n: number): void {
  const rnd = seeded(seed);
  for (let i = 0; i < n; i++) {
    const a = ((i + (rnd() - 0.5) * 0.7) / n) * Math.PI * 2;
    const l = r * (1.25 + rnd() * 0.75);
    const turn = (rnd() - 0.5) * 1.1;
    const p: P4[] = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const d = r * 0.45 + (l - r * 0.45) * t;
      const w = a + turn * t * t;
      p.push([
        Math.cos(w) * d,
        Math.sin(w) * d,
        0.1 * r * (1 - t) - 0.34 * t * t + 0.05,
        r * 0.17 * (1 - 0.8 * t),
      ]);
    }
    limb(b, p, HIDE, MAT.flesh, 6);
  }
}

function mound(b: MeshBuilder, r: number, h: number, seed: number): void {
  const rnd = seeded(seed);
  const p: [number, number][] = [
    [r * 1.06, -0.3],
    [r, 0],
    [r * 0.9, h * 0.35],
    [r * 0.66, h * 0.78],
    [r * 0.36, h],
  ];
  b.lathe(0, 0, p, 18, HIDE, MAT.flesh);
  // Swellings, so it is never a clean cone.
  for (let i = 0; i < 6; i++) {
    const a = rnd() * 6.28;
    const d = r * (0.5 + rnd() * 0.4);
    const s = r * (0.24 + rnd() * 0.24);
    sac(
      b,
      Math.cos(a) * d,
      Math.sin(a) * d,
      -0.08,
      s,
      h * (0.8 + rnd() * 0.7) + 0.08,
      i % 2 ? SHELL : HIDE,
      MAT.flesh,
      10,
    );
  }
}

/** The heart of a colony: a glowing maw under a cage of leaning ribs. */
function nest(): Mesh {
  const b = new MeshBuilder();
  const rnd = seeded(11);
  roots(b, 21, 0.42, 9);
  mound(b, 0.4, 0.16, 5);
  sac(b, 0.02, -0.01, 0.06, 0.2, 0.34, GREEN);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.28 + rnd() * 0.35;
    const h = 0.36 + rnd() * 0.36;
    const p: P4[] = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      // Out of the rim, up, and in over the maw.
      const d = 0.34 + 0.07 * Math.sin(t * 3.1) - 0.26 * t * t;
      const w = a + 0.35 * t;
      p.push([
        Math.cos(w) * d,
        Math.sin(w) * d,
        0.05 + h * Math.sin(t * 1.5),
        0.042 * (1 - 0.82 * t),
      ]);
    }
    limb(b, p, i % 3 === 0 ? BONE : HIDE, MAT.flesh, 6);
    const [x, y, z] = p[3];
    if (i % 2 === 0) sac(b, x, y, z - 0.03, 0.024, 0.05, GREEN, MAT.ichor, 8);
  }
  // One horn much taller than the rest.
  curl(b, [-0.2, 0.12, 0.08], 2.4, 0.2, 0.86, 0.62, 0.085, SHELL);
  curl(b, [0.24, 0.16, 0.06], 0.5, 0.16, 0.5, 0.6, 0.06, BONE);
  for (let i = 0; i < 6; i++) {
    const a = rnd() * 6.28;
    sac(
      b,
      Math.cos(a) * 0.44,
      Math.sin(a) * 0.44,
      -0.02,
      0.03 + rnd() * 0.03,
      0.07 + rnd() * 0.05,
      GREEN,
      MAT.ichor,
      8,
    );
  }
  return b.build();
}

/** A clutch of eggs, some about to hatch, held by feelers. */
function incubator(): Mesh {
  const b = new MeshBuilder();
  const rnd = seeded(33);
  roots(b, 44, 0.36, 7);
  mound(b, 0.36, 0.08, 8);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const d = 0.09 + 0.028 * i;
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    const s = 0.12 - i * 0.0065;
    sac(
      b,
      x,
      y,
      0.03,
      s,
      s * 2.5,
      i % 4 === 3 ? SHELL : ORANGE,
      i % 4 === 3 ? MAT.flesh : MAT.ichor,
    );
    // A leathery cup round its foot.
    b.lathe(
      x,
      y,
      [
        [s * 0.8, 0],
        [s * 1.12, s * 0.7],
        [s * 0.98, s * 1.05],
      ],
      9,
      HIDE,
      MAT.flesh,
    );
  }
  for (let i = 0; i < 5; i++) {
    const a = 0.6 + (i / 5) * 6.28 + rnd() * 0.5;
    curl(
      b,
      [Math.cos(a) * 0.33, Math.sin(a) * 0.33, 0],
      a + 2.6,
      0.16,
      0.34 + rnd() * 0.16,
      0.7,
      0.032,
      HIDE,
    );
  }
  return b.build();
}

/** Stings sunk in the ground, pumping what they find into a bladder. */
function extractor(): Mesh {
  const b = new MeshBuilder();
  const rnd = seeded(55);
  roots(b, 66, 0.26, 6);
  mound(b, 0.26, 0.14, 9);
  sac(b, 0.02, 0, 0.12, 0.17, 0.27, AMBER);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.28 + rnd() * 0.6;
    const reach = 0.36 + rnd() * 0.14;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const h = 0.34 + rnd() * 0.18;
    // An arched leg with the sting at its end.
    limb(
      b,
      [
        [c * 0.14, s * 0.14, 0.2, 0.042],
        [c * reach * 0.55, s * reach * 0.55, h, 0.036],
        [c * reach * 0.9, s * reach * 0.9, h * 0.72, 0.03],
        [c * reach, s * reach, 0.1, 0.022],
      ],
      SHELL,
      MAT.flesh,
      6,
    );
    limb(
      b,
      [
        [c * reach, s * reach, 0.12, 0.03],
        [c * reach * 1.03, s * reach * 1.03, -0.28, 0.006],
      ],
      BONE,
      MAT.flesh,
      5,
    );
    sac(b, c * reach, s * reach, 0.07, 0.034, 0.07, AMBER, MAT.ichor, 8);
  }
  // Crystals of what it has dug up.
  for (let i = 0; i < 7; i++) {
    const a = rnd() * 6.28;
    const d = 0.22 + rnd() * 0.26;
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    b.rod(
      [x, y, -0.04],
      [x + (rnd() - 0.5) * 0.07, y + (rnd() - 0.5) * 0.07, 0.08 + rnd() * 0.1],
      0.022,
      0.003,
      AMBER,
      MAT.ichor,
      5,
    );
  }
  return b.build();
}

/** A bent neck with a burning eye; it looks along +x. */
function tower(): Mesh {
  const b = new MeshBuilder();
  roots(b, 77, 0.3, 7);
  mound(b, 0.28, 0.12, 12);
  limb(
    b,
    [
      [-0.04, 0.02, 0.06, 0.13],
      [-0.13, 0.04, 0.26, 0.1],
      [-0.15, 0.02, 0.48, 0.078],
      [-0.08, -0.01, 0.68, 0.064],
      [0.02, 0, 0.8, 0.075],
    ],
    HIDE,
    MAT.flesh,
    9,
  );
  // Vertebrae down its back.
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const x = -0.13 - 0.1 * Math.sin(t * 2.6) - 0.04;
    const z = 0.2 + t * 0.52;
    limb(
      b,
      [
        [x + 0.05, 0.02, z, 0.026],
        [x - 0.075 + 0.02 * t, 0.02, z + 0.07, 0.004],
      ],
      BONE,
      MAT.flesh,
      5,
    );
  }
  // The head: a hood over the eye, and jaws round the muzzle.
  sac(b, 0.03, 0, 0.72, 0.13, 0.2, SHELL, MAT.flesh, 12);
  const eye: [number, number][] = [];
  for (let i = 0; i <= 6; i++) {
    const a = -Math.PI / 2 + (i / 6) * Math.PI;
    eye.push([0.074 * Math.cos(a), 0.82 + 0.074 * Math.sin(a)]);
  }
  b.lathe(0.115, 0, eye, 12, RED, MAT.ichor);
  for (const [y, z] of [
    [-0.09, 0.88],
    [0.1, 0.86],
    [0.02, 0.7],
  ]) {
    limb(
      b,
      [
        [0.05, y * 0.8, z, 0.034],
        [0.17, y * 1.15, 0.82 + (z - 0.82) * 1.3, 0.02],
        [0.27, y * 0.45, 0.82 + (z - 0.82) * 0.5, 0.004],
      ],
      BONE,
      MAT.flesh,
      6,
    );
  }
  return b.build();
}

/** Where the tower's eye is, in its own units. */
export const TOWER_EYE = [0.2, 0, 0.82] as const;

/** An orb kept floating in a cage of ribs. */
function generator(): Mesh {
  const b = new MeshBuilder();
  const rnd = seeded(88);
  roots(b, 99, 0.32, 7);
  mound(b, 0.32, 0.1, 15);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.28 + rnd() * 0.3;
    const top = 0.62 + rnd() * 0.2;
    const p: P4[] = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const d = 0.16 + 0.17 * Math.sin(t * Math.PI * 0.94);
      const w = a + 0.9 * t;
      p.push([
        Math.cos(w) * d,
        Math.sin(w) * d,
        0.05 + top * t,
        0.036 * (1 - 0.75 * t),
      ]);
    }
    limb(b, p, i % 2 ? HIDE : SHELL, MAT.flesh, 6);
  }
  const orb: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * Math.PI;
    orb.push([0.135 * Math.cos(a), 0.42 + 0.135 * Math.sin(a)]);
  }
  b.lathe(0, 0, orb, 16, CYAN, MAT.ichor);
  limb(
    b,
    [
      [0, 0, 0.06, 0.07],
      [0.02, 0.01, 0.2, 0.03],
      [0, 0, 0.29, 0.012],
    ],
    CYAN,
    MAT.ichor,
    7,
  );
  return b.build();
}

/** Two horns wound round each other, calling the sky. */
function beacon(): Mesh {
  const b = new MeshBuilder();
  roots(b, 111, 0.28, 6);
  mound(b, 0.26, 0.1, 18);
  for (const [phase, col, r] of [
    [0, HIDE, 0.06],
    [Math.PI, SHELL, 0.048],
  ] as const) {
    const p: P4[] = [];
    for (let k = 0; k <= 14; k++) {
      const t = k / 14;
      const w = phase + t * 7.5;
      const d = 0.15 * (1 - t) ** 0.7 + 0.012;
      p.push([
        Math.cos(w) * d,
        Math.sin(w) * d,
        0.04 + (phase === 0 ? 1.02 : 0.86) * t,
        r * (1 - 0.86 * t),
      ]);
    }
    limb(b, p, col, MAT.flesh, 6);
  }
  for (let i = 0; i < 5; i++) {
    const t = 0.14 + i * 0.17;
    sac(b, 0, 0, t, 0.055 * (1 - t * 0.6), 0.1, VIOLET, MAT.ichor, 8);
  }
  sac(b, 0.02, 0, 1.0, 0.034, 0.1, VIOLET, MAT.ichor, 8);
  return b.build();
}

/** A stretch of the tendons that join a colony: 1 long, along +x. */
function vein(): Mesh {
  const b = new MeshBuilder();
  limb(
    b,
    [
      [-0.56, 0, 0, 0.085],
      [-0.2, 0.03, 0.02, 0.12],
      [0.12, -0.03, 0.01, 0.09],
      [0.56, 0, 0, 0.085],
    ],
    HIDE,
    MAT.flesh,
    6,
  );
  limb(
    b,
    [
      [-0.52, -0.05, 0.075, 0.022],
      [-0.05, 0.05, 0.12, 0.03],
      [0.52, -0.05, 0.075, 0.022],
    ],
    GREEN,
    MAT.pulse,
    5,
  );
  return b.build();
}

/** Small growths that come up around a building as it gains levels. */
function pod(v: number): Mesh {
  const b = new MeshBuilder();
  if (v === 0) {
    sac(b, 0, 0, -0.12, 0.3, 0.62, HIDE, MAT.flesh, 9);
    sac(b, 0.04, 0.02, 0.26, 0.16, 0.36, GREEN, MAT.ichor, 8);
  } else {
    curl(b, [0, 0, -0.1], 0.4, 0.5, 1.1, 0.6, 0.15, SHELL);
    curl(b, [0.14, 0.1, -0.1], 2.2, 0.3, 0.66, 0.6, 0.1, HIDE);
  }
  return b.build();
}

/** A stretch of a tower's ray, 1 long, along +x. */
function ray(): Mesh {
  const b = new MeshBuilder();
  b.rod([-0.5, 0, 0], [0.5, 0, 0], 0.05, 0.05, RED, MAT.light, 5);
  return b.build();
}

export const ALIEN_MODELS = {
  alienNest: nest,
  alienIncubator: incubator,
  alienExtractor: extractor,
  alienTower: tower,
  alienGenerator: generator,
  alienBeacon: beacon,
  alienVein: vein,
  alienPod0: () => pod(0),
  alienPod1: () => pod(1),
  alienRay: ray,
} as const;
export type AlienModel = keyof typeof ALIEN_MODELS;
