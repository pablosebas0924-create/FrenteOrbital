/**
 * MeshBuilder — builds the 3D view's models out of simple solids. No textures
 * and no model files: every vertex carries a position, a normal, a colour and
 * a material number the shader turns into windows, glass, metal, lights…
 *
 * Model space: +x forward (east), +y right (south), +z up, all in the model's
 * own units (a building's plot is 1 across; a ship or plane is 1 long).
 */

export type RGB = readonly [number, number, number];
type P3 = readonly [number, number, number];

/** What the shader does with a surface. Keep in step with model.frag.glsl. */
export const MAT = {
  matte: 0,
  /** Painted in the owner's colour. */
  team: 1,
  /** A façade: rows of windows, some lit at night. */
  windows: 2,
  glass: 3,
  /** Glows by itself. */
  light: 4,
  metal: 5,
  concrete: 6,
  /** Blinks (aviation lights). */
  blink: 7,
  /** Ribbed sheet metal: containers, sheds. */
  ribbed: 8,
  /** Leaves. */
  foliage: 9,
  /** See-through effects: a ship's wake, a tractor beam, a shield's dome. */
  wake: 10,
  beam: 11,
  dome: 12,
  /** Lit from dusk to dawn: street lamps, crowns of towers. */
  lamp: 13,
  /** Pale trim, floodlit a little at night. */
  trim: 14,
  /** Alien: living hide, a glowing organ, light running along a vein. */
  flesh: 15,
  ichor: 16,
  pulse: 17,
} as const;
export type Material = (typeof MAT)[keyof typeof MAT];

export interface Mesh {
  /** x, y, z, nx, ny, nz per vertex. */
  geometry: Float32Array;
  /** r, g, b, material per vertex. */
  paint: Uint8Array;
  vertices: number;
  /** Highest point, in model units. */
  height: number;
}

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: P3): P3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export interface BodySection {
  x: number;
  /** Half width and half height of the ellipse. */
  ry: number;
  rz: number;
  z?: number;
}

export interface HullSection {
  x: number;
  /** Half beam at the deck and at the waterline. */
  deck: number;
  water: number;
  /** Deck height. */
  top: number;
}

/**
 * Level of detail: while building with withDetail, solids smaller than `min`
 * (in model units) are left out and round ones get fewer sides.
 */
let minSize = 0;
let sides = 1;

export function withDetail<T>(
  min: number,
  sideScale: number,
  make: () => T,
): T {
  minSize = min;
  sides = sideScale;
  try {
    return make();
  } finally {
    minSize = 0;
    sides = 1;
  }
}

/** Smallest detail kept by the withDetail around this call. */
export function detailLimit(): number {
  return minSize;
}

export class MeshBuilder {
  private geo: number[] = [];
  private col: number[] = [];
  private top = 0;
  // Placement applied to everything added next.
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private cos = 1;
  private sin = 0;
  private k = 1;

  /** Place what follows at (x, y, z), turned by yaw and scaled by k. */
  at(x: number, y: number, z = 0, yaw = 0, k = 1): this {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.cos = Math.cos(yaw);
    this.sin = Math.sin(yaw);
    this.k = k;
    return this;
  }

  private tooSmall(size: number): boolean {
    return size * this.k < minSize;
  }

  private seg(n: number): number {
    return sides === 1 ? n : Math.max(4, Math.round(n * sides));
  }

  private put(p: P3, n: P3, c: RGB, m: Material): void {
    const x = p[0] * this.k;
    const y = p[1] * this.k;
    const z = p[2] * this.k + this.oz;
    this.geo.push(
      this.ox + x * this.cos - y * this.sin,
      this.oy + x * this.sin + y * this.cos,
      z,
      n[0] * this.cos - n[1] * this.sin,
      n[0] * this.sin + n[1] * this.cos,
      n[2],
    );
    this.col.push(c[0], c[1], c[2], m);
    if (z > this.top) this.top = z;
  }

  tri(a: P3, b: P3, c: P3, away: P3, col: RGB, m: Material): this {
    let n = unit(cross(sub(b, a), sub(c, a)));
    if (dot(n, sub(a, away)) < 0) n = [-n[0], -n[1], -n[2]];
    this.put(a, n, col, m);
    this.put(b, n, col, m);
    this.put(c, n, col, m);
    return this;
  }

  /** A flat four-sided face; `away` is a point on its inner side. */
  quad(a: P3, b: P3, c: P3, d: P3, away: P3, col: RGB, m: Material): this {
    this.tri(a, b, c, away, col, m);
    this.tri(a, c, d, away, col, m);
    return this;
  }

  private smoothQuad(p: readonly P3[], n: readonly P3[], c: RGB, m: Material) {
    for (const i of [0, 1, 2, 0, 2, 3]) this.put(p[i], n[i], c, m);
  }

  /**
   * A box standing on z0, centred on (cx, cy). `taper` narrows the top;
   * `roof` paints the top face differently from the walls.
   */
  box(
    cx: number,
    cy: number,
    z0: number,
    sx: number,
    sy: number,
    sz: number,
    col: RGB,
    m: Material = MAT.matte,
    opt: { taper?: number; roof?: RGB; roofMat?: Material; yaw?: number } = {},
  ): this {
    // Two of the three sizes count: a mast or a flat marking goes first.
    const l = Math.max(sx, sy, sz);
    const mid2 = sx + sy + sz - l - Math.min(sx, sy, sz);
    if (this.tooSmall(Math.min(l, mid2 * 3))) return this;
    const { taper = 1, roof = col, yaw = 0 } = opt;
    const roofMat =
      opt.roofMat ?? (m === MAT.windows || m === MAT.ribbed ? MAT.matte : m);
    const hx = sx / 2;
    const hy = sy / 2;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const v = (x: number, y: number, z: number): P3 => [
      cx + x * c - y * s,
      cy + x * s + y * c,
      z,
    ];
    const z1 = z0 + sz;
    const tx = hx * taper;
    const ty = hy * taper;
    const b = [v(-hx, -hy, z0), v(hx, -hy, z0), v(hx, hy, z0), v(-hx, hy, z0)];
    const t = [v(-tx, -ty, z1), v(tx, -ty, z1), v(tx, ty, z1), v(-tx, ty, z1)];
    const mid: P3 = [cx, cy, z0 + sz / 2];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(b[i], b[j], t[j], t[i], mid, col, m);
    }
    this.quad(t[0], t[1], t[2], t[3], mid, roof, roofMat);
    if (z0 > 0.001) this.quad(b[0], b[1], b[2], b[3], mid, col, MAT.matte);
    return this;
  }

  /** A gabled roof over a rectangle, ridge along x. */
  gable(
    cx: number,
    cy: number,
    z0: number,
    sx: number,
    sy: number,
    h: number,
    col: RGB,
    wall: RGB = col,
    m: Material = MAT.matte,
    yaw = 0,
  ): this {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const v = (x: number, y: number, z: number): P3 => [
      cx + x * c - y * s,
      cy + x * s + y * c,
      z,
    ];
    const hx = sx / 2;
    const hy = sy / 2;
    const mid: P3 = [cx, cy, z0];
    const a = v(-hx, -hy, z0);
    const b = v(hx, -hy, z0);
    const d = v(hx, hy, z0);
    const e = v(-hx, hy, z0);
    const r0 = v(-hx, 0, z0 + h);
    const r1 = v(hx, 0, z0 + h);
    this.quad(a, b, r1, r0, mid, col, m);
    this.quad(e, d, r1, r0, mid, col, m);
    this.tri(a, e, r0, mid, wall, MAT.matte);
    this.tri(b, d, r1, mid, wall, MAT.matte);
    return this;
  }

  /** A solid of revolution around a vertical axis: [radius, z] from below. */
  lathe(
    cx: number,
    cy: number,
    profile: readonly (readonly [number, number])[],
    seg: number,
    col: RGB | ((i: number) => RGB),
    m: Material = MAT.matte,
  ): this {
    let far = 0;
    for (const [r, z] of profile) {
      far = Math.max(far, 2 * r, Math.min(z - profile[0][1], 6 * r));
    }
    if (this.tooSmall(far)) return this;
    seg = this.seg(seg);
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r0, z0] = profile[i];
      const [r1, z1] = profile[i + 1];
      const l = Math.hypot(z1 - z0, r0 - r1) || 1;
      const nr = (z1 - z0) / l;
      const nz = (r0 - r1) / l;
      const c = typeof col === "function" ? col(i) : col;
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * Math.PI * 2;
        const a1 = ((k + 1) / seg) * Math.PI * 2;
        const c0 = Math.cos(a0);
        const s0 = Math.sin(a0);
        const c1 = Math.cos(a1);
        const s1 = Math.sin(a1);
        this.smoothQuad(
          [
            [cx + r0 * c0, cy + r0 * s0, z0],
            [cx + r0 * c1, cy + r0 * s1, z0],
            [cx + r1 * c1, cy + r1 * s1, z1],
            [cx + r1 * c0, cy + r1 * s0, z1],
          ],
          [
            [c0 * nr, s0 * nr, nz],
            [c1 * nr, s1 * nr, nz],
            [c1 * nr, s1 * nr, nz],
            [c0 * nr, s0 * nr, nz],
          ],
          c,
          m,
        );
      }
    }
    return this;
  }

  /** A vertical cylinder or cone with a flat top. */
  cyl(
    cx: number,
    cy: number,
    z0: number,
    r0: number,
    r1: number,
    h: number,
    col: RGB,
    m: Material = MAT.matte,
    seg = 10,
    cap: RGB = col,
  ): this {
    this.lathe(
      cx,
      cy,
      [
        [r0, z0],
        [r1, z0 + h],
      ],
      seg,
      col,
      m,
    );
    if (r1 > 0.0005 && !this.tooSmall(Math.max(2 * r0, Math.min(h, 6 * r0)))) {
      this.disc(
        cx,
        cy,
        z0 + h,
        r1,
        cap,
        m === MAT.windows ? MAT.matte : m,
        seg,
      );
    }
    return this;
  }

  /** A flat upward-facing disc. */
  disc(
    cx: number,
    cy: number,
    z: number,
    r: number,
    col: RGB,
    m: Material = MAT.matte,
    seg = 16,
  ): this {
    const up: P3 = [0, 0, 1];
    if (this.tooSmall(2 * r)) return this;
    seg = this.seg(seg);
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2;
      const a1 = ((k + 1) / seg) * Math.PI * 2;
      this.put([cx, cy, z], up, col, m);
      this.put([cx + r * Math.cos(a0), cy + r * Math.sin(a0), z], up, col, m);
      this.put([cx + r * Math.cos(a1), cy + r * Math.sin(a1), z], up, col, m);
    }
    return this;
  }

  /** Half a sphere (or a flattened one) standing on z0. */
  dome(
    cx: number,
    cy: number,
    z0: number,
    r: number,
    h: number,
    col: RGB,
    m: Material = MAT.matte,
    seg = 14,
  ): this {
    const p: [number, number][] = [];
    for (let i = 0; i <= 5; i++) {
      const a = (i / 5) * (Math.PI / 2);
      p.push([r * Math.cos(a), z0 + h * Math.sin(a)]);
    }
    return this.lathe(cx, cy, p, seg, col, m);
  }

  /** A round bar between two points. */
  rod(
    a: P3,
    b: P3,
    r0: number,
    r1: number,
    col: RGB,
    m: Material = MAT.matte,
    seg = 6,
  ): this {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const wide = 2 * Math.max(r0, r1);
    if (this.tooSmall(Math.min(Math.max(long, wide), wide * 4))) return this;
    seg = this.seg(seg);
    const d = unit(sub(b, a));
    const ref: P3 = Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    const u = unit(cross(d, ref));
    const v = cross(d, u);
    const ring = (c: P3, r: number, k: number): [P3, P3] => {
      const t = (k / seg) * Math.PI * 2;
      const n: P3 = [
        u[0] * Math.cos(t) + v[0] * Math.sin(t),
        u[1] * Math.cos(t) + v[1] * Math.sin(t),
        u[2] * Math.cos(t) + v[2] * Math.sin(t),
      ];
      return [[c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r], n];
    };
    for (let k = 0; k < seg; k++) {
      const [p0, n0] = ring(a, r0, k);
      const [p1, n1] = ring(a, r0, k + 1);
      const [p2, n2] = ring(b, r1, k + 1);
      const [p3, n3] = ring(b, r1, k);
      this.smoothQuad([p0, p1, p2, p3], [n0, n1, n2, n3], col, m);
      this.tri(p3, p2, b, a, col, m);
    }
    return this;
  }

  /** A streamlined body along x: a fuselage, a missile, a submarine. */
  body(
    sections: readonly BodySection[],
    seg: number,
    col: RGB | ((i: number, a: number) => RGB),
    m: Material | ((i: number, a: number) => Material) = MAT.matte,
  ): this {
    seg = this.seg(seg);
    const at = (s: BodySection, a: number): P3 => [
      s.x,
      s.ry * Math.cos(a),
      (s.z ?? 0) + s.rz * Math.sin(a),
    ];
    const normal = (i: number, a: number): P3 => {
      const p = sections[Math.max(0, i - 1)];
      const q = sections[Math.min(sections.length - 1, i + 1)];
      const s = sections[i];
      const slope = (q.ry + q.rz - p.ry - p.rz) / 2 / (q.x - p.x || 1);
      const e = Math.max(1e-4, s.ry);
      const f = Math.max(1e-4, s.rz);
      const n = unit([0, Math.cos(a) / e, Math.sin(a) / f]);
      return unit([-slope, n[1], n[2]]);
    };
    for (let i = 0; i + 1 < sections.length; i++) {
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * Math.PI * 2;
        const a1 = ((k + 1) / seg) * Math.PI * 2;
        const mid = (a0 + a1) / 2;
        this.smoothQuad(
          [
            at(sections[i], a0),
            at(sections[i], a1),
            at(sections[i + 1], a1),
            at(sections[i + 1], a0),
          ],
          [normal(i, a0), normal(i, a1), normal(i + 1, a1), normal(i + 1, a0)],
          typeof col === "function" ? col(i, mid) : col,
          typeof m === "function" ? m(i, mid) : m,
        );
      }
    }
    return this;
  }

  /** A ship's hull, bow at +x: sides down to the water and a deck on top. */
  hull(
    sections: readonly HullSection[],
    side: RGB,
    deck: RGB,
    opt: {
      sideMat?: Material;
      deckMat?: Material;
      /** Paint of the band at the waterline. */
      boot?: RGB;
    } = {},
  ): this {
    const { sideMat = MAT.matte, deckMat = MAT.matte, boot } = opt;
    const line = 0.012;
    for (let i = 0; i + 1 < sections.length; i++) {
      const a = sections[i];
      const b = sections[i + 1];
      const mid: P3 = [(a.x + b.x) / 2, 0, 0];
      for (const sgn of [-1, 1]) {
        const at = (s: HullSection, z: number): P3 => [
          s.x,
          sgn * (s.water + (s.deck - s.water) * (z / Math.max(1e-4, s.top))),
          z,
        ];
        if (boot !== undefined) {
          this.quad(
            at(a, -0.02),
            at(b, -0.02),
            at(b, line),
            at(a, line),
            mid,
            boot,
            MAT.matte,
          );
        }
        const z0 = boot === undefined ? -0.02 : line;
        this.quad(
          at(a, z0),
          at(b, z0),
          at(b, b.top),
          at(a, a.top),
          mid,
          side,
          sideMat,
        );
      }
      this.quad(
        [a.x, -a.deck, a.top],
        [b.x, -b.deck, b.top],
        [b.x, b.deck, b.top],
        [a.x, a.deck, a.top],
        [mid[0], 0, -1],
        deck,
        deckMat,
      );
    }
    // The stern (first section).
    const s = sections[0];
    this.quad(
      [s.x, -s.water, -0.02],
      [s.x, s.water, -0.02],
      [s.x, s.deck, s.top],
      [s.x, -s.deck, s.top],
      [s.x + 1, 0, 0],
      side,
      sideMat,
    );
    return this;
  }

  /** A thin flat plate: a wing, a fin, a rotor. Corners in order. */
  plate(
    corners: readonly P3[],
    thick: P3,
    col: RGB,
    m: Material = MAT.matte,
  ): this {
    const n = corners.length;
    const up = corners.map((p): P3 => [
      p[0] + thick[0],
      p[1] + thick[1],
      p[2] + thick[2],
    ]);
    const mid: P3 = [0, 1, 2].map(
      (k) => corners.reduce((a, p) => a + p[k], 0) / n + thick[k] / 2,
    ) as unknown as P3;
    for (let i = 1; i + 1 < n; i++) {
      this.tri(up[0], up[i], up[i + 1], mid, col, m);
      this.tri(corners[0], corners[i], corners[i + 1], mid, col, m);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.quad(corners[i], corners[j], up[j], up[i], mid, col, m);
    }
    return this;
  }

  /** A round tree or a conifer. */
  tree(x: number, y: number, z: number, h: number, conifer = false): this {
    const g: RGB = conifer ? [40, 74, 46] : [70, 104, 48];
    this.cyl(x, y, z, h * 0.07, h * 0.05, h * 0.35, [86, 66, 46], MAT.matte, 4);
    if (conifer) {
      this.lathe(
        x,
        y,
        [
          [h * 0.28, z + h * 0.25],
          [0, z + h],
        ],
        6,
        g,
        MAT.foliage,
      );
    } else {
      this.lathe(
        x,
        y,
        [
          [h * 0.12, z + h * 0.28],
          [h * 0.34, z + h * 0.52],
          [h * 0.28, z + h * 0.82],
          [0, z + h],
        ],
        7,
        g,
        MAT.foliage,
      );
    }
    return this;
  }

  /** A pole with the owner's flag. */
  flag(x: number, y: number, z: number, h: number): this {
    h *= 0.85;
    this.cyl(x, y, z, 0.0045, 0.003, h, [210, 212, 214], MAT.metal, 5);
    // Two folds, so it hangs like cloth.
    const w = h * 0.23;
    const sway = h * 0.045;
    const fold: P3[] = [
      [x, y, z + h * 0.98],
      [x + w, y + sway, z + h * 0.955],
      [x + 2 * w, y - sway * 0.4, z + h * 0.94],
    ];
    const drop = h * 0.29;
    for (let i = 0; i < 2; i++) {
      const [a, b] = [fold[i], fold[i + 1]];
      this.plate(
        [[a[0], a[1], a[2] - drop], [b[0], b[1], b[2] - drop], b, a],
        [0, 0.003, 0],
        [235, 235, 235],
        MAT.team,
      );
    }
    return this;
  }

  /** Where the next vertex goes, for shift. */
  mark(): number {
    return this.geo.length;
  }

  /** Move everything added since a mark. */
  shift(mark: number, dx: number, dy: number, dz: number): this {
    for (let i = mark; i < this.geo.length; i += 6) {
      this.geo[i] += dx;
      this.geo[i + 1] += dy;
      this.geo[i + 2] += dz;
    }
    return this;
  }

  build(): Mesh {
    return {
      geometry: new Float32Array(this.geo),
      paint: new Uint8Array(this.col),
      vertices: this.geo.length / 6,
      height: this.top,
    };
  }
}

/** Seeded random numbers, so a model is the same every time it is built. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
