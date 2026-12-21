/**
 * Particles — smoke, fire, steam, dust and spray of the 3D view: a pool of
 * camera-facing puffs moved on the CPU and drawn in one instanced call.
 */

import { createProgram } from "../gl/utils/GlUtils";
import puffFrag from "./shaders/puff.frag.glsl?raw";
import puffVert from "./shaders/puff.vert.glsl?raw";
import type { Projection3D } from "./View3D";

const FLOATS = 12;

type RGB = readonly [number, number, number];

export interface Puff {
  x: number;
  y: number;
  h: number;
  /** Tiles per second. */
  vx?: number;
  vy?: number;
  vh?: number;
  /** Radius at birth and at death, in tiles. */
  r0: number;
  r1: number;
  /** Seconds it lives. */
  life: number;
  color: RGB;
  /** Colour it cools down to. */
  to?: RGB;
  alpha: number;
  /** How fast it takes its second colour (1 = by the end of its life). */
  cool?: number;
  /** 1 = fire (shines), 0 = smoke; and how much is left at the end. */
  hot?: number;
  hotTo?: number;
  /** Share of the speed lost per second. */
  drag?: number;
  /** Seconds before it shows. */
  wait?: number;
  /** Part of a mushroom cloud instead of flying freely. */
  cloud?: Cloud;
  ring?: number;
  turn0?: number;
  off?: number;
}

interface Cloud {
  x: number;
  y: number;
  h: number;
  radius: number;
  top: number;
}

interface Live extends Puff {
  age: number;
  turn: number;
  spin: number;
  seed: number;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - (1 - clamp(x)) ** 3;

export class Particles {
  private live: Live[] = [];
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private quad: WebGLBuffer;
  private inst: WebGLBuffer;
  private data: Float32Array;
  private count = 0;
  private u: Record<string, WebGLUniformLocation | null> = {};

  constructor(
    private gl: WebGL2RenderingContext,
    private noise: WebGLTexture,
    private max: number,
  ) {
    this.program = createProgram(gl, puffVert, puffFrag, "Particles");
    for (const k of ["uViewProj", "uEye", "uScale", "uNoise", "uTint"]) {
      this.u[k] = gl.getUniformLocation(this.program, k);
    }
    this.data = new Float32Array(max * 2 * FLOATS);
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.inst = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.STREAM_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i + 1, 1);
    }
    gl.bindVertexArray(null);
  }

  /** Share of the pool still free, 0–1. */
  get room(): number {
    return 1 - this.live.length / this.max;
  }

  add(p: Puff): void {
    if (this.live.length >= this.max) return;
    this.live.push({
      ...p,
      age: -(p.wait ?? 0),
      turn: p.turn0 ?? Math.random() * 6.28,
      spin: (Math.random() - 0.5) * 0.6,
      seed: Math.random(),
    });
  }

  /** A puff that lives for this frame only (its motion worked out elsewhere). */
  still(
    x: number,
    y: number,
    h: number,
    r: number,
    color: RGB,
    alpha: number,
    hot: number,
    seed: number,
  ): void {
    if (this.count >= this.max * 2) return;
    this.write(x, y, h, r, color, alpha, seed * 6.28, hot, seed);
  }

  private write(
    x: number,
    y: number,
    h: number,
    r: number,
    c: RGB,
    alpha: number,
    turn: number,
    hot: number,
    seed: number,
  ): void {
    const o = this.count * FLOATS;
    const d = this.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = h;
    d[o + 3] = r;
    d[o + 4] = c[0];
    d[o + 5] = c[1];
    d[o + 6] = c[2];
    d[o + 7] = alpha;
    d[o + 8] = turn;
    d[o + 9] = hot;
    d[o + 10] = seed;
    d[o + 11] = 0;
    this.count++;
  }

  /** Move everything on by dt seconds and lay out this frame's puffs. */
  step(dt: number): void {
    this.count = 0;
    let keep = 0;
    for (const p of this.live) {
      p.age += dt;
      if (p.age >= p.life) continue;
      this.live[keep++] = p;
      if (p.age < 0) continue;
      const t = p.age / p.life;
      const c = p.cloud;
      let r = p.r0 + (p.r1 - p.r0) * easeOut(t);
      if (c !== undefined) {
        const rise = easeOut(t * 1.7);
        const a = p.turn0 ?? 0;
        if ((p.ring ?? 0) >= 0) {
          // The cap: a smoke ring rolling outwards as it climbs.
          const roll = (p.ring ?? 0) + p.age * 1.6;
          const wide = c.radius * (0.12 + 0.5 * easeOut(t * 1.3));
          const thick = c.radius * (0.1 + 0.2 * rise) * (p.off ?? 1);
          const out = wide + thick * Math.cos(roll);
          p.x = c.x + Math.cos(a) * out;
          p.y = c.y + Math.sin(a) * out;
          p.h = c.h + c.top * rise + thick * 0.8 * Math.sin(roll);
        } else {
          // The stem, sucked up under the cap.
          const up = clamp((p.off ?? 0) * 0.9);
          const waist = c.radius * (0.1 + 0.16 * (1 - up) ** 3);
          p.x = c.x + Math.cos(a) * waist;
          p.y = c.y + Math.sin(a) * waist;
          p.h = c.h + c.top * rise * up;
        }
      } else {
        const k = Math.exp(-(p.drag ?? 0) * dt);
        p.vx = (p.vx ?? 0) * k;
        p.vy = (p.vy ?? 0) * k;
        p.vh = (p.vh ?? 0) * k;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.h = Math.max(r * 0.2, p.h + p.vh * dt);
      }
      p.turn += p.spin * dt;
      const fade = Math.min(1, t * 12) * (1 - clamp((t - 0.45) / 0.55) ** 1.5);
      const mix = clamp(t * (p.cool ?? 1.8));
      const to = p.to ?? p.color;
      const col: RGB = [
        p.color[0] + (to[0] - p.color[0]) * mix,
        p.color[1] + (to[1] - p.color[1]) * mix,
        p.color[2] + (to[2] - p.color[2]) * mix,
      ];
      const hot = p.hot ?? 0;
      const heat = hot + ((p.hotTo ?? hot) - hot) * mix;
      if (r < 0.01) r = 0.01;
      this.write(p.x, p.y, p.h, r, col, p.alpha * fade, p.turn, heat, p.seed);
    }
    this.live.length = keep;
  }

  draw(p: Projection3D, tint: RGB): void {
    if (this.count === 0) return;
    const gl = this.gl;
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.u.uViewProj, false, p.viewProj);
    gl.uniform3f(this.u.uEye, p.eye[0], p.eye[1], p.eye[2]);
    gl.uniform2f(this.u.uScale, p.ground[0], p.scaleY);
    gl.uniform3f(this.u.uTint, tint[0], tint[1], tint[2]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.uniform1i(this.u.uNoise, 0);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * FLOATS);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(null);
  }

  // ---- Ready-made effects ----

  /** A shell, missile or ship going up: flash, fireball, smoke, sparks. */
  blast(x: number, y: number, h: number, size: number, detail: number): void {
    this.add({
      x,
      y,
      h: h + size * 0.3,
      r0: size * 0.4,
      r1: size * 1.5,
      life: 0.28,
      color: [1, 0.93, 0.75],
      alpha: 0.95,
      hot: 1,
    });
    const n = Math.ceil(9 * detail);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const s = size * (0.6 + Math.random() * 1.1);
      const life = 0.9 + Math.random() * 1.1;
      this.add({
        x,
        y,
        h: h + size * 0.2,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        vh: size * (0.6 + Math.random() * 1.3),
        r0: size * 0.22,
        r1: size * (0.6 + Math.random() * 0.4),
        life,
        color: [1, 0.62, 0.22],
        to: [0.2, 0.19, 0.18],
        alpha: 0.85,
        hot: 1,
        hotTo: 0,
        drag: 1.9,
      });
    }
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const s = size * (2 + Math.random() * 3);
      this.add({
        x,
        y,
        h: h + size * 0.2,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        vh: size * (1 + Math.random() * 3),
        r0: size * 0.09,
        r1: size * 0.02,
        life: 0.4 + Math.random() * 0.5,
        color: [1, 0.8, 0.4],
        alpha: 1,
        hot: 1,
        drag: 2.6,
      });
    }
  }

  /**
   * A nuclear blast: flash, fireball, dust rolling out as far as `reach`, and
   * a mushroom cloud `radius` across climbing to `top`.
   */
  nuke(
    x: number,
    y: number,
    h: number,
    reach: number,
    radius: number,
    top: number,
    detail: number,
  ): void {
    const cloud: Cloud = { x, y, h, radius, top };
    const life = 7 + Math.min(3, radius / 20);
    this.add({
      x,
      y,
      h: h + radius * 0.25,
      r0: radius * 0.5,
      r1: radius * 1.9,
      life: 0.5,
      color: [1, 0.97, 0.9],
      alpha: 1,
      hot: 1,
    });
    this.add({
      x,
      y,
      h: h + radius * 0.2,
      r0: radius * 0.4,
      r1: radius * 0.8,
      life: 1.3,
      color: [1, 0.85, 0.55],
      to: [1, 0.45, 0.12],
      alpha: 1,
      hot: 1,
    });
    const cap = Math.ceil(84 * detail);
    for (let i = 0; i < cap; i++) {
      const inner = i % 3 === 0;
      this.add({
        x,
        y,
        h,
        cloud,
        turn0: (i / cap) * 6.283 * 5,
        ring: Math.random() * 6.283,
        off: inner ? 0.35 : 0.75 + Math.random() * 0.4,
        r0: radius * 0.14,
        r1: radius * (0.34 + Math.random() * 0.14),
        life: life * (0.85 + Math.random() * 0.25),
        color: [1, 0.55, 0.2],
        to: inner ? [0.95, 0.5, 0.28] : [0.95, 0.86, 0.76],
        alpha: 0.92,
        cool: inner ? 3 : 5,
        hot: inner ? 1 : 0.8,
        hotTo: 0,
      });
    }
    const stem = Math.ceil(34 * detail);
    for (let i = 0; i < stem; i++) {
      this.add({
        x,
        y,
        h,
        cloud,
        ring: -1,
        turn0: Math.random() * 6.283,
        off: i / stem,
        r0: radius * 0.1,
        r1: radius * (0.16 + 0.12 * (1 - i / stem)),
        life: life * (0.75 + Math.random() * 0.2),
        color: [1, 0.5, 0.2],
        to: [0.82, 0.72, 0.62],
        alpha: 0.9,
        cool: 5,
        hot: 0.7,
        hotTo: 0,
      });
    }
    const dust = Math.ceil(44 * detail);
    for (let i = 0; i < dust; i++) {
      const a = (i / dust) * 6.283 + Math.random() * 0.2;
      const s = reach * (0.95 + Math.random() * 0.35);
      this.add({
        x,
        y,
        h: h + radius * 0.08,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        vh: radius * 0.05,
        r0: radius * 0.14,
        r1: Math.max(radius * 0.3, reach * 0.2) * (0.8 + Math.random() * 0.5),
        life: life * (0.35 + Math.random() * 0.25),
        color: [0.95, 0.82, 0.66],
        to: [0.88, 0.8, 0.7],
        alpha: 0.5,
        drag: 1.15,
        wait: 0.12,
      });
    }
  }

  clear(): void {
    this.live.length = 0;
    this.count = 0;
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.program);
    gl.deleteBuffer(this.quad);
    gl.deleteBuffer(this.inst);
    gl.deleteVertexArray(this.vao);
  }
}
