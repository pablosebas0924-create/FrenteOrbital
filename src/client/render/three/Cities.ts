/**
 * Cities — draws every city of the Earth as separate buildings standing on
 * the relief, with streets painted on the ground under them. A city's layout
 * (CityPlan) is worked out the first time it is seen up close and again when
 * it, a neighbour or the ground changes. From far away a city is one model.
 */

import { createProgram } from "../gl/utils/GlUtils";
import type { BuildingModel } from "./buildings";
import { BUILDING_UNIT, buildingFor } from "./buildings";
import type { CitySite, Plan } from "./CityPlan";
import { cityRadius, layoutCity, planCity } from "./CityPlan";
import type { ModelInstance } from "./ModelPass";
import groundFrag from "./shaders/city.frag.glsl?raw";
import groundVert from "./shaders/city.vert.glsl?raw";

/** Neighbours further than this never matter to a layout. */
const REACH = 40;
/** A new building takes this long to go up. */
const GROW_MS = 1500;
/** Milliseconds a frame may spend on layouts, so a crowded view flows. */
const BUDGET_MS = 4;
/** Ground under a building may rise this much across it (tiles). */
const STEEPEST = 0.95;

const FLOATS = 6;
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, -1],
  [1, 1],
  [-1, 1],
] as const;

export interface CityPaint {
  r: number;
  g: number;
  b: number;
  tint: number;
  glow: number;
  /** 0–1 while it is being built. */
  rise: number;
}

interface City extends CitySite {
  plan: Plan | null;
  dirty: boolean;
  items: ModelInstance[];
  /** When each building appeared, by lot. */
  since: Map<string, number>;
  growing: number;
  vao: WebGLVertexArrayObject | null;
  vbo: WebGLBuffer | null;
  /** Vertices of the paving, the streets and the lamps' light. */
  parts: [number, number, number];
}

export interface Surroundings {
  heightAt: (x: number, y: number) => number;
  /** Land that can be built on. */
  dry: (x: number, y: number) => boolean;
  rails: (x: number, y: number) => boolean;
  /** Other structures' plots: centre and radius. */
  plots: () => Iterable<{ x: number; y: number; r: number }>;
}

export class Cities {
  private cities = new Map<number, City>();
  private program: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private shown: City[] = [];
  private spent = 0;
  /** Worn ground around the other structures shown: x, y, radius each. */
  private yards: number[] = [];
  /** The aliens' living carpet, likewise. */
  private creep: number[] = [];
  private yardVao: WebGLVertexArrayObject;
  private yardVbo: WebGLBuffer;

  constructor(
    private gl: WebGL2RenderingContext,
    private world: Surroundings,
    /** Share of the lamps drawn, 0–1. */
    private detail: number,
  ) {
    this.program = createProgram(gl, groundVert, groundFrag, "Cities");
    for (const k of [
      "uCamera",
      "uPxPerTile",
      "uNight",
      "uTime",
      "uLayer",
      "uWinter",
    ]) {
      this.u[k] = gl.getUniformLocation(this.program, k);
    }
    [this.yardVao, this.yardVbo] = this.makeVao();
  }

  private makeVao(): [WebGLVertexArrayObject, WebGLBuffer] {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    const vbo = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, FLOATS * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, FLOATS * 4, 8);
    gl.bindVertexArray(null);
    return [vao, vbo];
  }

  /** Worn ground around a structure, so its yard fades into the land. */
  yard(x: number, y: number, r: number): void {
    this.yards.push(x, y, r);
  }

  growth(x: number, y: number, r: number): void {
    this.creep.push(x, y, r);
  }

  private drawDiscs(discs: readonly number[]): void {
    const n = discs.length / 3;
    if (n === 0) return;
    const v = new Float32Array(n * 6 * FLOATS);
    let o = 0;
    for (let i = 0; i < n; i++) {
      const x = discs[i * 3];
      const y = discs[i * 3 + 1];
      const r = discs[i * 3 + 2];
      for (const [cx, cy] of CORNERS) {
        v.set([x + cx * r, y + cy * r, cx, cy, 0.42, (x * 0.37) % 1], o);
        o += FLOATS;
      }
    }
    const gl = this.gl;
    gl.bindVertexArray(this.yardVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.yardVbo);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, n * 6);
  }

  /** Add a city or bring it up to date. */
  set(id: number, x: number, y: number, level: number): void {
    const c = this.cities.get(id);
    if (c !== undefined && c.x === x && c.y === y && c.level === level) return;
    if (c !== undefined && c.x === x && c.y === y) {
      c.level = level;
    } else {
      if (c !== undefined) this.remove(id);
      const seed =
        (Math.imul(Math.floor(x), 73856093) ^
          Math.imul(Math.floor(y), 19349663)) >>>
        0;
      this.cities.set(id, {
        id,
        x,
        y,
        level,
        seed,
        plan: null,
        dirty: true,
        items: [],
        since: new Map(),
        growing: 0,
        vao: null,
        vbo: null,
        parts: [0, 0, 0],
      });
    }
    this.disturb(x, y, REACH);
  }

  remove(id: number): void {
    const c = this.cities.get(id);
    if (c === undefined) return;
    this.free(c);
    this.cities.delete(id);
    this.disturb(c.x, c.y, REACH);
  }

  has(id: number): boolean {
    return this.cities.has(id);
  }

  /** Something changed around here: lay the cities near it out again. */
  disturb(x: number, y: number, reach: number): void {
    for (const c of this.cities.values()) {
      if (Math.hypot(c.x - x, c.y - y) <= reach) c.dirty = true;
    }
  }

  disturbAll(): void {
    for (const c of this.cities.values()) c.dirty = true;
  }

  /** Before the first `show` of a frame. */
  begin(): void {
    this.shown.length = 0;
    this.yards.length = 0;
    this.creep.length = 0;
    this.spent = 0;
  }

  /**
   * Add a city's buildings to the list. False while its layout isn't ready
   * (draw it from afar instead).
   */
  show(
    id: number,
    paint: CityPaint,
    now: number,
    lamps: boolean,
    list: ModelInstance[],
  ): boolean {
    const c = this.cities.get(id);
    if (c === undefined) return false;
    if (c.dirty && this.spent < BUDGET_MS) {
      const from = performance.now();
      this.layout(c, now);
      this.spent += performance.now() - from;
    }
    if (c.vao === null) return false;
    this.shown.push(c);
    const plain = paint.tint === 0 && paint.glow === 0 && paint.rise >= 1;
    const grow = now < c.growing;
    for (let i = 0; i < c.items.length; i++) {
      const m = c.items[i];
      if (m.model === "lamp" && !lamps) continue;
      m.r = paint.r;
      m.g = paint.g;
      m.b = paint.b;
      m.tint = paint.tint;
      m.glow = paint.glow;
      if (!plain || grow || m.rise !== 1) {
        const born = c.since.get(m.key!) ?? 0;
        const wait = (m.seed ?? 0) * 700;
        const up = Math.min(1, Math.max(0, (now - born - wait) / GROW_MS));
        // A building site goes up house by house.
        const site = Math.min(
          1,
          Math.max(0, paint.rise * 1.6 - (m.seed ?? 0) * 0.6),
        );
        m.rise = paint.rise < 1 ? site : up;
        if (m.rise <= 0.02) continue;
      }
      list.push(m);
    }
    return true;
  }

  private layout(c: City, now: number): void {
    c.dirty = false;
    c.plan ??= planCity(c.seed);
    const near: CitySite[] = [];
    for (const o of this.cities.values()) {
      if (o !== c && Math.hypot(o.x - c.x, o.y - c.y) <= REACH) near.push(o);
    }
    const plots: { x: number; y: number; r: number }[] = [];
    for (const p of this.world.plots()) {
      if (Math.hypot(p.x - c.x, p.y - c.y) < REACH) plots.push(p);
    }
    const { dry, rails, heightAt } = this.world;
    const free = (x: number, y: number, half: number): boolean => {
      if (
        !dry(x, y) ||
        !dry(x - half, y - half) ||
        !dry(x + half, y - half) ||
        !dry(x - half, y + half) ||
        !dry(x + half, y + half)
      ) {
        return false;
      }
      if (half > 0.3 && rails(x, y)) return false;
      return plots.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + half);
    };
    const l = layoutCity(c.plan, c, near, free);

    const first = c.vao === null;
    const before = c.since;
    c.since = new Map();
    c.items = [];
    const put = (
      model: BuildingModel,
      x: number,
      y: number,
      yaw: number,
      size: number,
      r: number,
      half: number,
    ): boolean => {
      let low = Infinity;
      let high = -Infinity;
      for (const [dx, dy] of [
        [0, 0],
        [-half, -half],
        [half, -half],
        [-half, half],
        [half, half],
      ]) {
        const h = heightAt(x + dx, y + dy);
        low = Math.min(low, h);
        high = Math.max(high, h);
      }
      const small = model === "lamp" || model.startsWith("grove");
      if (!small && high - low > STEEPEST) return false;
      const key = `${x.toFixed(1)},${y.toFixed(1)},${model}`;
      const born = before.get(key) ?? (first ? -Infinity : now);
      c.since.set(key, born);
      if (born === now) c.growing = now + GROW_MS + 800;
      c.items.push({
        key,
        model,
        x,
        y,
        // On the uphill side; the foundations fill in below.
        h: small ? heightAt(x, y) : low + (high - low) * 0.72 + 0.02,
        scale: BUILDING_UNIT * size,
        yaw,
        rise: 1,
        r: 1,
        g: 1,
        b: 1,
        seed: r,
      });
      return true;
    };
    // The landmark takes the lot nearest to the centre that is big enough.
    let mark = -1;
    let best = Infinity;
    l.lots.forEach((o, i) => {
      const d = Math.hypot(o.x - c.x, o.y - c.y) - o.size * 2;
      if (d < best) {
        best = d;
        mark = i;
      }
    });
    const landmark: BuildingModel =
      c.level >= 9 ? "spire" : c.level >= 3 ? "hall" : "church";
    l.lots.forEach((o, i) => {
      const model = i === mark ? landmark : buildingFor(o.urban, o.r, o.size);
      const size = i === mark ? 0.92 : 0.86 + 0.14 * Math.min(1, o.size - 0.3);
      if (!put(model, o.x, o.y, o.yaw, size, o.r, o.size * 0.4)) {
        put("grove1", o.x, o.y, o.r * 6, 0.9, o.r, 0.2);
      }
    });
    l.lamps.forEach((o, i) => {
      if (i % Math.max(1, Math.round(1 / this.detail)) !== 0) return;
      const a = (i * 0.618) % 1;
      put("lamp", o.x, o.y, a * 6.28, 1, a, 0);
    });
    this.upload(c, l.streets, l.lots, l.lamps);
  }

  /** Paving, streets and pools of lamplight, as flat shapes on the map. */
  private upload(
    c: City,
    streets: { x0: number; y0: number; x1: number; y1: number; w: number }[],
    lots: { x: number; y: number; size: number; urban: number; r: number }[],
    lamps: { x: number; y: number }[],
  ): void {
    const v: number[] = [];
    const quad = (p: number[][]) => {
      for (const i of [0, 1, 2, 0, 2, 3]) v.push(...p[i]);
    };
    const disc = (x: number, y: number, r: number, a: number, b: number) =>
      quad([
        [x - r, y - r, -1, -1, a, b],
        [x + r, y - r, 1, -1, a, b],
        [x + r, y + r, 1, 1, a, b],
        [x - r, y + r, -1, 1, a, b],
      ]);
    for (const l of lots) disc(l.x, l.y, l.size * 1.25, l.urban, l.r);
    const paving = v.length / FLOATS;
    for (const s of streets) {
      const l = Math.hypot(s.x1 - s.x0, s.y1 - s.y0) || 1;
      const ux = (s.x1 - s.x0) / l;
      const uy = (s.y1 - s.y0) / l;
      const h = s.w / 2 + 0.09;
      // A little longer at both ends, so bends have no gaps.
      const e = s.w * 0.24;
      const ax = s.x0 - ux * e;
      const ay = s.y0 - uy * e;
      const bx = s.x1 + ux * e;
      const by = s.y1 + uy * e;
      const nx = -uy * h;
      const ny = ux * h;
      quad([
        [ax - nx, ay - ny, -1, 0, h, 0],
        [ax + nx, ay + ny, 1, 0, h, 0],
        [bx + nx, by + ny, 1, l, h, 0],
        [bx - nx, by - ny, -1, l, h, 0],
      ]);
    }
    const roads = v.length / FLOATS - paving;
    lamps.forEach((l, i) => disc(l.x, l.y, 2.1, 0, (i * 0.618) % 1));
    const light = v.length / FLOATS - paving - roads;

    const gl = this.gl;
    if (c.vao === null) {
      [c.vao, c.vbo] = this.makeVao();
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, c.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    c.parts = [paving, roads, light];
  }

  /**
   * Paint the ground of the cities shown last frame into the ground picture:
   * paving and streets, or (`light`) what the street lamps shine on.
   */
  drawGround(
    camera: Float32Array,
    pxPerTile: number,
    night: number,
    light: boolean,
    /** The Christmas snow (0 or 1) and the map's height. */
    winter: readonly [number, number],
  ): void {
    if (this.shown.length + this.yards.length + this.creep.length === 0) return;
    const gl = this.gl;
    gl.useProgram(this.program);
    gl.uniformMatrix3fv(this.u.uCamera, false, camera);
    gl.uniform1f(this.u.uPxPerTile, pxPerTile);
    gl.uniform1f(this.u.uNight, night);
    gl.uniform2f(this.u.uWinter, winter[0], winter[1]);
    gl.uniform1f(this.u.uTime, (performance.now() / 1000) % 3141.59);
    gl.enable(gl.BLEND);
    if (light) gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    for (const layer of light ? [2] : [0, 1]) {
      gl.uniform1i(this.u.uLayer, layer);
      if (layer === 0) this.drawDiscs(this.yards);
      for (const c of this.shown) {
        const from =
          layer === 0 ? 0 : layer === 1 ? c.parts[0] : c.parts[0] + c.parts[1];
        if (c.vao === null || c.parts[layer] === 0) continue;
        gl.bindVertexArray(c.vao);
        gl.drawArrays(gl.TRIANGLES, from, c.parts[layer]);
      }
    }
    if (this.creep.length > 0) {
      gl.uniform1i(this.u.uLayer, light ? 4 : 3);
      this.drawDiscs(this.creep);
    }
    gl.bindVertexArray(null);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Radius a city covers, for deciding what is on screen. */
  static reach(level: number): number {
    return cityRadius(level) * 1.3;
  }

  private free(c: City): void {
    this.gl.deleteVertexArray(c.vao);
    this.gl.deleteBuffer(c.vbo);
    c.vao = null;
    c.vbo = null;
  }

  dispose(): void {
    for (const c of this.cities.values()) this.free(c);
    this.cities.clear();
    this.gl.deleteVertexArray(this.yardVao);
    this.gl.deleteBuffer(this.yardVbo);
    this.gl.deleteProgram(this.program);
  }
}
