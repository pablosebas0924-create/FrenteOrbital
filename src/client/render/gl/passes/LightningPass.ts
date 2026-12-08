/**
 * LightningPass — Frente Orbital: purely cosmetic electric bolts that a
 * railgun slug throws off along its straight flight path.
 *
 * For every railgun shot in flight it draws a few jagged bolts between the
 * gun and the slug (re-randomised every few frames so they crackle) plus
 * short branching sparks around the slug itself. When the slug lands the
 * bolts linger and fade out for a moment. Geometry is built on the CPU each
 * frame as thin quads in world space; nothing here touches the simulation.
 */

import type { UnitState } from "../../types";
import { UT_RAILGUN_SHOT } from "../../types";
import { createProgram } from "../utils/GlUtils";

import fragSrc from "../shaders/lightning/lightning.frag.glsl?raw";
import vertSrc from "../shaders/lightning/lightning.vert.glsl?raw";

const FLOATS_PER_VERTEX = 4; // x, y, alpha, core
/** How long the bolts linger after the slug lands (ms). */
const FADE_MS = 1800;
/** How often the bolt shapes are re-rolled (ms). */
const REROLL_MS = 70;

interface Shot {
  originX: number;
  originY: number;
  headX: number;
  headY: number;
  /** Still charging on the gun (no bolts yet). */
  charging: boolean;
  /** performance.now() when it landed, or -1 while in flight. */
  landedAt: number;
  seed: number;
}

export class LightningPass {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private buf: WebGLBuffer;
  private uCamera: WebGLUniformLocation;
  private shots = new Map<number, Shot>();
  private data = new Float32Array(4096);
  private count = 0;
  private lastRoll = 0;
  private roll = 0;

  constructor(
    gl: WebGL2RenderingContext,
    private mapW: number,
  ) {
    this.gl = gl;
    this.program = createProgram(gl, vertSrc, fragSrc, "LightningPass");
    this.uCamera = gl.getUniformLocation(this.program, "uCamera")!;
    this.vao = gl.createVertexArray()!;
    this.buf = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const stride = FLOATS_PER_VERTEX * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 12);
    gl.bindVertexArray(null);
  }

  /** Track railgun slugs from the latest unit states. */
  updateUnits(units: ReadonlyMap<number, UnitState>): void {
    const now = performance.now();
    for (const u of units.values()) {
      if (u.unitType !== UT_RAILGUN_SHOT) continue;
      const x = (u.pos % this.mapW) + 0.5;
      const y = Math.floor(u.pos / this.mapW) + 0.5;
      let s = this.shots.get(u.id);
      if (s === undefined) {
        s = {
          originX: x,
          originY: y,
          headX: x,
          headY: y,
          charging: true,
          landedAt: -1,
          seed: u.id * 7919,
        };
        this.shots.set(u.id, s);
      }
      if (x !== s.originX || y !== s.originY) s.charging = false;
      s.headX = x;
      s.headY = y;
      if (!u.isActive && s.landedAt < 0) {
        s.landedAt = u.reachedTarget ? now : now - FADE_MS;
      }
    }
    for (const [id, s] of this.shots) {
      if (!units.has(id) && s.landedAt < 0) s.landedAt = now;
      if (s.landedAt >= 0 && now - s.landedAt > FADE_MS) this.shots.delete(id);
    }
  }

  draw(cameraMatrix: Float32Array, zoom: number): void {
    if (this.shots.size === 0) return;
    const now = performance.now();
    if (now - this.lastRoll > REROLL_MS) {
      this.lastRoll = now;
      this.roll++;
    }
    this.count = 0;
    // Line widths are in screen pixels, converted to tiles.
    const px = 1 / Math.max(0.05, zoom);
    for (const s of this.shots.values()) {
      if (s.charging) {
        this.sparks(s.headX, s.headY, 3, 4, s.seed + this.roll, 0.9, px);
        continue;
      }
      const fade =
        s.landedAt < 0 ? 1 : Math.max(0, 1 - (now - s.landedAt) / FADE_MS);
      if (fade <= 0) continue;
      const dx = s.headX - s.originX;
      const dy = s.headY - s.originY;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      for (let b = 0; b < 3; b++) {
        const rand = mulberry(s.seed + this.roll * 31 + b * 977);
        const amp = Math.min(6, 1.5 + len * 0.01) * (b === 0 ? 1 : 1.6);
        this.bolt(s, len, amp, rand, fade * (b === 0 ? 1 : 0.55), px);
      }
      if (s.landedAt < 0) {
        this.sparks(s.headX, s.headY, 5, 7, s.seed + this.roll, fade, px);
      } else {
        this.sparks(s.headX, s.headY, 8, 14, s.seed + this.roll, fade, px);
      }
    }
    if (this.count === 0) return;

    const gl = this.gl;
    gl.useProgram(this.program);
    gl.uniformMatrix3fv(this.uCamera, false, cameraMatrix);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      this.data.subarray(0, this.count * FLOATS_PER_VERTEX),
      gl.DYNAMIC_DRAW,
    );
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(null);
  }

  /** A jagged bolt from the gun to the slug. */
  private bolt(
    s: Shot,
    len: number,
    amp: number,
    rand: () => number,
    alpha: number,
    px: number,
  ): void {
    const steps = Math.max(4, Math.min(60, Math.floor(len / 6)));
    const nx = -(s.headY - s.originY) / len;
    const ny = (s.headX - s.originX) / len;
    let prevX = s.originX;
    let prevY = s.originY;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const off = i === steps ? 0 : (rand() * 2 - 1) * amp;
      const x = s.originX + (s.headX - s.originX) * t + nx * off;
      const y = s.originY + (s.headY - s.originY) * t + ny * off;
      // Brighter toward the slug.
      const a = alpha * (0.35 + 0.65 * t);
      this.segment(prevX, prevY, x, y, 7 * px, a * 0.4, 0);
      this.segment(prevX, prevY, x, y, 2.2 * px, a, 1);
      prevX = x;
      prevY = y;
    }
  }

  /** Short forked sparks around a point. */
  private sparks(
    cx: number,
    cy: number,
    n: number,
    reach: number,
    seed: number,
    alpha: number,
    px: number,
  ): void {
    const rand = mulberry(seed * 13 + 5);
    for (let i = 0; i < n; i++) {
      let x = cx;
      let y = cy;
      let ang = rand() * Math.PI * 2;
      for (let k = 0; k < 3; k++) {
        ang += (rand() - 0.5) * 1.4;
        const step = reach * (0.25 + rand() * 0.25);
        const nx = x + Math.cos(ang) * step;
        const ny = y + Math.sin(ang) * step;
        const a = alpha * (1 - k * 0.3);
        this.segment(x, y, nx, ny, 3.5 * px, a * 0.35, 0);
        this.segment(x, y, nx, ny, 1.2 * px, a, 1);
        x = nx;
        y = ny;
      }
    }
  }

  /** One thick line segment as two triangles. */
  private segment(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width: number,
    alpha: number,
    core: number,
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const ox = (-dy / len) * width * 0.5;
    const oy = (dx / len) * width * 0.5;
    this.ensure(6);
    const v = this.data;
    let o = this.count * FLOATS_PER_VERTEX;
    const put = (x: number, y: number) => {
      v[o++] = x;
      v[o++] = y;
      v[o++] = alpha;
      v[o++] = core;
    };
    put(x0 + ox, y0 + oy);
    put(x0 - ox, y0 - oy);
    put(x1 + ox, y1 + oy);
    put(x1 + ox, y1 + oy);
    put(x0 - ox, y0 - oy);
    put(x1 - ox, y1 - oy);
    this.count += 6;
  }

  private ensure(vertices: number): void {
    const need = (this.count + vertices) * FLOATS_PER_VERTEX;
    if (need <= this.data.length) return;
    const next = new Float32Array(Math.max(need, this.data.length * 2));
    next.set(this.data);
    this.data = next;
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.program);
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.buf);
  }
}

/** Small seeded PRNG (cosmetic only). */
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
