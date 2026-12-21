/**
 * HeightField — the relief of the 3D view, made from the map's terrain bytes
 * (bit 7 land, low 5 bits how high the land or how far from shore the sea).
 * Plains stay near sea level, highlands roll and mountains break into ridges.
 * Two textures: the height in tiles, and how much land / how deep the water.
 */

/** Tallest peaks, in tiles, on a map about 2000 tiles wide. */
const PEAK = 11;
const BLUR = 2;
/** A levelled plot slopes back to the land this far out (in its radii). */
const SLOPE = 1.9;

interface Pad {
  x: number;
  y: number;
  /** Half the side of the plot, in tiles. */
  r: number;
  /** 1 = dead level; less keeps that much of the land's own shape. */
  flat: number;
}

function hash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function noise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy);
  const b = hash(ix + 1, iy);
  const c = hash(ix, iy + 1);
  const d = hash(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}

/** 0 in the valleys, 1 along the crests. */
function ridges(x: number, y: number): number {
  // Bent coordinates keep the crests from lining up.
  const wx = x + 14 * noise(x / 31 + 7, y / 31);
  const wy = y + 14 * noise(x / 31, y / 31 + 60);
  const big = noise(x / 70 + 20, y / 70 + 20);
  const a = 1 - Math.abs(2 * noise(wx / 21, wy / 21) - 1);
  const b = 1 - Math.abs(2 * noise(wx / 8.3 + 40, wy / 8.3) - 1);
  const c = noise(x / 2.7, y / 2.7 + 90);
  return (a * a * 0.6 + a * b * 0.3 + c * 0.1) * (0.6 + 0.8 * big);
}

/**
 * Impact craters of all sizes: a bowl with a raised rim. In tiles, up and
 * down from the plain; `many` is the share of places that have one.
 */
function craters(x: number, y: number, many: number): number {
  let h = 0;
  for (const cell of [74, 31, 13]) {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const a = hash(cx + i + cell * 17, cy + j);
        if (a > many) continue;
        const r = cell * (0.2 + 0.28 * hash(cx + i, cy + j + cell * 31));
        const px =
          (cx + i + 0.2 + 0.6 * hash(cx + i + 91, cy + j + cell)) * cell;
        const py =
          (cy + j + 0.2 + 0.6 * hash(cx + i + cell, cy + j + 57)) * cell;
        const d = Math.hypot(x - px, y - py) / r;
        if (d > 1.7) continue;
        const depth = Math.min(3.2, r * 0.17);
        const rim = Math.exp(-((d - 1) ** 2) * (d < 1 ? 26 : 9)) * depth * 0.55;
        // A flat floor under steep walls.
        const bowl =
          d < 1 ? -depth * (1 - Math.max(0, (d - 0.45) / 0.55) ** 2) : 0;
        h += rim + bowl;
      }
    }
  }
  return h;
}

export class HeightField {
  readonly w: number;
  readonly h: number;
  /** Map tiles per texel. */
  readonly step: number;
  readonly max: number;
  readonly heightTex: WebGLTexture;
  readonly fieldTex: WebGLTexture;
  /** The relief as the map has it, and as levelled for the buildings. */
  private natural: Float32Array;
  private data: Float32Array;
  private pads = new Map<number, Pad>();
  private changed: Pad[] = [];

  constructor(
    private gl: WebGL2RenderingContext,
    bytes: Uint8Array,
    private mapW: number,
    private mapH: number,
    maxWidth: number,
    /** Share of the land with craters: 0 on Earth. */
    private cratered = 0,
  ) {
    this.step = Math.max(1, Math.ceil(mapW / maxWidth));
    this.w = Math.ceil(mapW / this.step);
    this.h = Math.ceil(mapH / this.step);
    // Bigger maps show more tiles of the same mountain: raise it to match.
    this.max = PEAK * Math.min(2, Math.max(0.9, Math.sqrt(mapW / 2064)));
    this.natural = new Float32Array(this.w * this.h);
    this.data = new Float32Array(this.w * this.h);
    const make = (internal: number, levels: number, filter: number) => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, levels, internal, this.w, this.h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    gl.activeTexture(gl.TEXTURE0);
    const levels = 5;
    this.heightTex = make(gl.R16F, levels, gl.LINEAR_MIPMAP_LINEAR);
    this.fieldTex = make(gl.RG8, levels, gl.LINEAR_MIPMAP_LINEAR);
    this.refresh(bytes, 0, 0, mapW - 1, mapH - 1);
  }

  /** Recompute the part of the relief around a rectangle of tiles. */
  refresh(
    bytes: Uint8Array,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): void {
    const { w, h, step, mapW, mapH, gl } = this;
    const reach = BLUR * 2 + 1;
    const cx0 = Math.max(0, Math.floor(x0 / step) - reach);
    const cy0 = Math.max(0, Math.floor(y0 / step) - reach);
    const cx1 = Math.min(w - 1, Math.floor(x1 / step) + reach);
    const cy1 = Math.min(h - 1, Math.floor(y1 / step) + reach);
    const rw = cx1 - cx0 + 1;
    const rh = cy1 - cy0 + 1;
    let raw = new Float32Array(rw * rh);
    let land = new Float32Array(rw * rh);
    let deep = new Float32Array(rw * rh);
    const lift = new Float32Array(32);
    const down = new Float32Array(32);
    for (let m = 0; m < 32; m++) {
      lift[m] = 0.035 + Math.pow(m / 30, 1.35);
      down[m] = Math.pow(m / 31, 0.75);
    }
    for (let j = 0; j < rh; j++) {
      const ty0 = (cy0 + j) * step;
      const ty1 = Math.min(mapH, ty0 + step);
      for (let i = 0; i < rw; i++) {
        const tx0 = (cx0 + i) * step;
        const tx1 = Math.min(mapW, tx0 + step);
        let a = 0;
        let l = 0;
        let d = 0;
        let n = 0;
        for (let y = ty0; y < ty1; y++) {
          for (let x = tx0; x < tx1; x++) {
            const b = bytes[y * mapW + x];
            n++;
            if ((b & 0x9f) === 0x9f) {
              // Impassable: off the edge of the world.
              d += 1;
            } else if (b & 0x80) {
              l++;
              a += lift[b & 31];
            } else {
              d += down[b & 31];
            }
          }
        }
        const k = j * rw + i;
        raw[k] = a / n;
        land[k] = l / n;
        deep[k] = d / n;
      }
    }
    // Two box blurs make a smooth bell; less on coarse maps.
    const r = step > 1 ? 1 : BLUR;
    let tmp = new Float32Array(rw * rh);
    const blur = (src: Float32Array<ArrayBuffer>, radius: number) => {
      const n = 2 * radius + 1;
      for (let j = 0; j < rh; j++) {
        const o = j * rw;
        let s = 0;
        for (let k = -radius; k <= radius; k++) {
          s += src[o + Math.min(rw - 1, Math.max(0, k))];
        }
        for (let i = 0; i < rw; i++) {
          tmp[o + i] = s / n;
          s +=
            src[o + Math.min(rw - 1, i + radius + 1)] -
            src[o + Math.max(0, i - radius)];
        }
      }
      for (let i = 0; i < rw; i++) {
        let s = 0;
        for (let k = -radius; k <= radius; k++) {
          s += tmp[Math.min(rh - 1, Math.max(0, k)) * rw + i];
        }
        for (let j = 0; j < rh; j++) {
          src[j * rw + i] = s / n;
          s +=
            tmp[Math.min(rh - 1, j + radius + 1) * rw + i] -
            tmp[Math.max(0, j - radius) * rw + i];
        }
      }
      return src;
    };
    raw = blur(blur(raw, r), r);
    land = blur(land, 1);
    deep = blur(blur(deep, 1), 1);
    tmp = new Float32Array(0);

    const heights = new Float32Array(rw * rh);
    const field = new Uint8Array(rw * rh * 2);
    for (let j = 0; j < rh; j++) {
      for (let i = 0; i < rw; i++) {
        const k = j * rw + i;
        const c = land[k];
        field[k * 2] = c * 255;
        field[k * 2 + 1] = Math.min(1, deep[k]) * 255;
        const v = raw[k];
        if (c < 0.02) continue;
        const shore = Math.min(1, Math.max(0, (c - 0.6) * 2.5));
        let y = v;
        if (v > 0.05) {
          const x = (cx0 + i) * step;
          const z = (cy0 + j) * step;
          const wild = Math.min(1, (v - 0.07) * 2.4);
          if (wild > 0) y = v * (1 - wild + wild * (0.4 + 1.0 * ridges(x, z)));
        }
        let t = y * this.max;
        if (this.cratered > 0) {
          const x = (cx0 + i + 0.5) * step;
          const z = (cy0 + j + 0.5) * step;
          t = Math.max(0.1, t * 0.8 + 2.4 + craters(x, z, this.cratered));
        }
        heights[k] = t * shore * shore;
      }
    }
    for (let j = 0; j < rh; j++) {
      this.natural.set(
        heights.subarray(j * rw, (j + 1) * rw),
        (cy0 + j) * w + cx0,
      );
    }
    this.level(cx0, cy0, cx1, cy1);
    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      cx0,
      cy0,
      rw,
      rh,
      gl.RG,
      gl.UNSIGNED_BYTE,
      field,
    );
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /** Level the ground for a building, or let it go back (null). */
  setPad(id: number, x: number, y: number, r: number, flat = 1): void {
    const old = this.pads.get(id);
    if (old !== undefined) {
      if (old.x === x && old.y === y && old.r === r) return;
      this.changed.push(old);
    }
    const pad = { x, y, r, flat };
    this.pads.set(id, pad);
    this.changed.push(pad);
  }

  removePad(id: number): void {
    const old = this.pads.get(id);
    if (old === undefined) return;
    this.pads.delete(id);
    this.changed.push(old);
  }

  /** Bring the ground up to date with the pads set since the last call. */
  applyPads(): void {
    if (this.changed.length === 0) return;
    const { step, w, h } = this;
    let cx0 = w;
    let cy0 = h;
    let cx1 = 0;
    let cy1 = 0;
    for (const p of this.changed) {
      const reach = p.r * SLOPE + step * 2;
      cx0 = Math.min(cx0, Math.floor((p.x - reach) / step));
      cy0 = Math.min(cy0, Math.floor((p.y - reach) / step));
      cx1 = Math.max(cx1, Math.ceil((p.x + reach) / step));
      cy1 = Math.max(cy1, Math.ceil((p.y + reach) / step));
    }
    this.changed.length = 0;
    this.level(
      Math.max(0, cx0),
      Math.max(0, cy0),
      Math.min(w - 1, cx1),
      Math.min(h - 1, cy1),
    );
  }

  /** Recompute the levelled relief in a rectangle of texels and upload it. */
  private level(cx0: number, cy0: number, cx1: number, cy1: number): void {
    const { w, step, gl, natural, data } = this;
    const rw = cx1 - cx0 + 1;
    const rh = cy1 - cy0 + 1;
    if (rw <= 0 || rh <= 0) return;
    for (let j = cy0; j <= cy1; j++) {
      data.set(natural.subarray(j * w + cx0, j * w + cx1 + 1), j * w + cx0);
    }
    // Cities first: a neighbour's level yard goes over their gentle slopes.
    const pads = [...this.pads.values()].sort((a, b) => a.flat - b.flat);
    for (const p of pads) {
      const reach = p.r * SLOPE;
      const i0 = Math.max(cx0, Math.floor((p.x - reach) / step));
      const i1 = Math.min(cx1, Math.ceil((p.x + reach) / step));
      const j0 = Math.max(cy0, Math.floor((p.y - reach) / step));
      const j1 = Math.min(cy1, Math.ceil((p.y + reach) / step));
      if (i0 > i1 || j0 > j1) continue;
      const c =
        natural[
          Math.min(this.h - 1, Math.floor(p.y / step)) * w +
            Math.min(w - 1, Math.floor(p.x / step))
        ];
      for (let j = j0; j <= j1; j++) {
        const dy = Math.abs((j + 0.5) * step - p.y);
        for (let i = i0; i <= i1; i++) {
          const dx = Math.abs((i + 0.5) * step - p.x);
          // A square with rounded corners, sloping off to the land around.
          const d = Math.pow(dx ** 4 + dy ** 4, 0.25) / p.r;
          if (d >= SLOPE) continue;
          const t = Math.min(1, Math.max(0, (SLOPE - d) / (SLOPE - 1.12)));
          const k = j * w + i;
          data[k] += (c - data[k]) * t * t * (3 - 2 * t) * p.flat;
        }
      }
    }
    const part = new Float32Array(rw * rh);
    for (let j = 0; j < rh; j++) {
      const o = (cy0 + j) * w + cx0;
      part.set(data.subarray(o, o + rw), j * rw);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.heightTex);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      cx0,
      cy0,
      rw,
      rh,
      gl.RED,
      gl.FLOAT,
      part,
    );
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /** Land, up to the waterline? */
  land(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.mapW || y >= this.mapH) return false;
    const i = Math.min(this.w - 1, Math.floor(x / this.step));
    const j = Math.min(this.h - 1, Math.floor(y / this.step));
    return this.natural[j * this.w + i] > 0.02;
  }

  /** Dry land, clear of the beach? (Height as the map has it.) */
  dry(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.mapW || y >= this.mapH) return false;
    const i = Math.min(this.w - 1, Math.floor(x / this.step));
    const j = Math.min(this.h - 1, Math.floor(y / this.step));
    return this.natural[j * this.w + i] > 0.14;
  }

  /** Ground height at a map position, in tiles (0 on water and off the map). */
  heightAt(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.mapW || y >= this.mapH) return 0;
    const u = Math.max(0, x / this.step - 0.5);
    const v = Math.max(0, y / this.step - 0.5);
    const i = Math.min(this.w - 1, Math.floor(u));
    const j = Math.min(this.h - 1, Math.floor(v));
    const i1 = Math.min(this.w - 1, i + 1);
    const j1 = Math.min(this.h - 1, j + 1);
    const fx = u - i;
    const fy = v - j;
    const d = this.data;
    const a = d[j * this.w + i] * (1 - fx) + d[j * this.w + i1] * fx;
    const b = d[j1 * this.w + i] * (1 - fx) + d[j1 * this.w + i1] * fx;
    return a * (1 - fy) + b * fy;
  }

  dispose(): void {
    this.gl.deleteTexture(this.heightTex);
    this.gl.deleteTexture(this.fieldTex);
  }
}

/**
 * A 256² repeating texture of noise for the ground's fine detail: soft fractal
 * noise (r), sharper grain (g), white noise (b) and crests (a).
 */
export function createNoiseTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const n = 256;
  const px = new Uint8Array(n * n * 4);
  const wrap = (x: number, y: number, period: number, seed: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let fx = x - ix;
    let fy = y - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const at = (i: number, j: number) =>
      hash(
        (((i % period) + period) % period) + seed,
        ((j % period) + period) % period,
      );
    const a = at(ix, iy);
    const b = at(ix + 1, iy);
    const c = at(ix, iy + 1);
    const d = at(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
  };
  const fractal = (u: number, v: number, base: number, seed: number) => {
    let s = 0;
    let a = 0.5;
    let p = base;
    for (let o = 0; o < 4; o++) {
      s += a * wrap(u * p, v * p, p, seed + o * 57);
      a *= 0.5;
      p *= 2;
    }
    return s / 0.9375;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n;
      const v = y / n;
      const i = (y * n + x) * 4;
      const soft = (fractal(u, v, 6, 0) - 0.5) * 1.7 + 0.5;
      const grain = (fractal(u, v, 24, 900) - 0.5) * 1.7 + 0.5;
      px[i] = Math.min(255, Math.max(0, soft * 255));
      px[i + 1] = Math.min(255, Math.max(0, grain * 255));
      px[i + 2] = hash(x + 4000, y) * 255;
      const c = 1 - Math.abs(2 * fractal(u, v, 8, 300) - 1);
      px[i + 3] = c * c * 255;
    }
  }
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA8,
    n,
    n,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    px,
  );
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return t;
}
