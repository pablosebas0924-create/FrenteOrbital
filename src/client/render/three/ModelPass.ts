/**
 * ModelPass — draws every building, ship, plane and missile of the 3D view,
 * one instanced draw call per model. Models are built the first time they are
 * needed, at three levels of detail picked by their size on screen.
 */

import { createProgram } from "../gl/utils/GlUtils";
import type { AlienModel } from "./aliens";
import { ALIEN_MODELS } from "./aliens";
import type { BuildingModel } from "./buildings";
import { BUILDING_MODELS } from "./buildings";
import type { Light } from "./Light";
import { withLight } from "./Light";
import { withDetail } from "./MeshBuilder";
import modelFrag from "./shaders/model.frag.glsl?raw";
import modelVert from "./shaders/model.vert.glsl?raw";
import shadowFrag from "./shaders/shadow.frag.glsl?raw";
import type { StructureModel } from "./structures";
import { STRUCTURE_MODELS } from "./structures";
import type { VehicleModel } from "./vehicles";
import { VEHICLE_MODELS } from "./vehicles";

export type ModelName =
  | StructureModel
  | VehicleModel
  | BuildingModel
  | AlienModel;

const MODELS = {
  ...STRUCTURE_MODELS,
  ...VEHICLE_MODELS,
  ...BUILDING_MODELS,
  ...ALIEN_MODELS,
};

export interface ModelInstance {
  /** For the owner of a list that is kept between frames. */
  key?: string;
  model: ModelName;
  x: number;
  y: number;
  /** Height of the model's origin, in tiles. */
  h: number;
  /** Tiles per model unit. */
  scale: number;
  yaw?: number;
  pitch?: number;
  roll?: number;
  /** 0–1: how much of the building stands (a building site). */
  rise?: number;
  r: number;
  g: number;
  b: number;
  /** Below 1 it is drawn see-through, after everything solid. */
  alpha?: number;
  /** 0–1: wash the whole model with r, g, b. */
  tint?: number;
  /** Extra light of the instance's colour. */
  glow?: number;
  seed?: number;
  /** Casts no shadow (ghosts, things high up). */
  noShadow?: boolean;
}

/** Smallest detail kept and share of the sides, by level. */
const LODS = [
  { min: 0, sides: 1 },
  { min: 0.03, sides: 0.7 },
  { min: 0.085, sides: 0.5 },
  { min: 0.17, sides: 0.35 },
] as const;

/** Size on screen (device px of one model unit) under which a level is used. */
const LOD_PX = [130, 48, 24] as const;

const FLOATS = 16;

interface Batch {
  vao: WebGLVertexArrayObject;
  geometry: WebGLBuffer;
  paint: WebGLBuffer;
  vertices: number;
  height: number;
  /** Stands on the ground, where snow gathers on it. */
  ground: boolean;
  list: ModelInstance[];
  first: number;
}

export class ModelPass {
  private program: WebGLProgram;
  private shadowProgram: WebGLProgram;
  private batches = new Map<string, Batch>();
  private instances: WebGLBuffer;
  private data = new Float32Array(FLOATS * 512);
  private u: Record<string, WebGLUniformLocation | null> = {};
  private uShadowViewProj: WebGLUniformLocation | null;

  constructor(private gl: WebGL2RenderingContext) {
    this.program = createProgram(
      gl,
      modelVert,
      withLight(modelFrag),
      "ModelPass",
    );
    this.shadowProgram = createProgram(
      gl,
      modelVert,
      shadowFrag,
      "ModelPass.shadow",
    );
    for (const k of ["uViewProj", "uEye", "uTime", "uWinter"]) {
      this.u[k] = gl.getUniformLocation(this.program, k);
    }
    this.uShadowViewProj = gl.getUniformLocation(
      this.shadowProgram,
      "uViewProj",
    );
    this.instances = gl.createBuffer()!;
  }

  /** Height of a model in its own units. */
  heightOf(model: ModelName): number {
    return this.batch(model, 0).height;
  }

  private batch(model: ModelName, lod: number): Batch {
    const key = `${model}/${lod}`;
    let b = this.batches.get(key);
    if (b !== undefined) return b;
    const gl = this.gl;
    const { min, sides } = LODS[lod];
    // A city's buildings are small against their unit: keep more of them.
    const keep = model in BUILDING_MODELS ? min * 0.3 : min;
    const mesh = withDetail(keep, sides, MODELS[model]);
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const geometry = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, geometry);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.geometry, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    const paint = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, paint);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.paint, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 4, 0);
    for (let i = 3; i <= 6; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    b = {
      vao,
      geometry,
      paint,
      vertices: mesh.vertices,
      height: mesh.height,
      ground: model in BUILDING_MODELS || model in STRUCTURE_MODELS,
      list: [],
      first: 0,
    };
    this.batches.set(key, b);
    return b;
  }

  /**
   * Sort this frame's instances into batches and upload them. pxPerTile is
   * the scale at the middle of the screen.
   */
  prepare(list: readonly ModelInstance[], pxPerTile: number): void {
    for (const b of this.batches.values()) b.list.length = 0;
    let n = 0;
    for (const m of list) {
      const px = m.scale * pxPerTile;
      let lod = 0;
      while (lod < LOD_PX.length && px < LOD_PX[lod]) lod++;
      this.batch(m.model, lod).list.push(m);
      n++;
    }
    if (n === 0) return;
    if (this.data.length < n * FLOATS) {
      this.data = new Float32Array(Math.ceil(n * 1.5) * FLOATS);
    }
    const d = this.data;
    let i = 0;
    for (const b of this.batches.values()) {
      if (b.list.length === 0) continue;
      b.first = i / FLOATS;
      for (const m of b.list) {
        d[i] = m.x;
        d[i + 1] = m.y;
        d[i + 2] = m.h;
        d[i + 3] = m.scale;
        d[i + 4] = m.yaw ?? 0;
        d[i + 5] = m.pitch ?? 0;
        d[i + 6] = m.roll ?? 0;
        d[i + 7] = m.rise ?? 1;
        d[i + 8] = m.r;
        d[i + 9] = m.g;
        d[i + 10] = m.b;
        d[i + 11] = m.alpha ?? 1;
        d[i + 12] = m.seed ?? 0;
        d[i + 13] = m.tint ?? 0;
        d[i + 14] = b.height;
        d[i + 15] = m.glow ?? 0;
        i += FLOATS;
      }
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, d.subarray(0, i), gl.STREAM_DRAW);
  }

  private drawBatch(b: Batch, first: number, count: number): void {
    const gl = this.gl;
    gl.bindVertexArray(b.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    const at = (b.first + first) * FLOATS * 4;
    for (let k = 0; k < 4; k++) {
      gl.vertexAttribPointer(
        3 + k,
        4,
        gl.FLOAT,
        false,
        FLOATS * 4,
        at + k * 16,
      );
    }
    gl.drawArraysInstanced(gl.TRIANGLES, 0, b.vertices, count);
  }

  /** Runs of a batch's instances that pass a test, as few calls as possible. */
  private runs(
    want: (m: ModelInstance) => boolean,
    before?: (b: Batch) => void,
  ): void {
    for (const b of this.batches.values()) {
      if (b.list.length > 0) before?.(b);
      let from = -1;
      for (let i = 0; i <= b.list.length; i++) {
        const ok = i < b.list.length && want(b.list[i]);
        if (ok && from < 0) from = i;
        if (!ok && from >= 0) {
          this.drawBatch(b, from, i - from);
          from = -1;
        }
      }
    }
    this.gl.bindVertexArray(null);
  }

  drawShadow(shadowMat: Float32Array): void {
    const gl = this.gl;
    gl.useProgram(this.shadowProgram);
    gl.uniformMatrix4fv(this.uShadowViewProj, false, shadowMat);
    this.runs((m) => m.noShadow !== true && (m.alpha ?? 1) >= 1);
  }

  draw(
    viewProj: Float32Array,
    eye: Float32Array,
    time: number,
    light: Light,
    ghosts: boolean,
    /** The Christmas snow (0 or 1) and the map's height. */
    winter: readonly [number, number],
  ): void {
    const gl = this.gl;
    gl.useProgram(this.program);
    light.apply(this.program);
    gl.uniformMatrix4fv(this.u.uViewProj, false, viewProj);
    gl.uniform3f(this.u.uEye, eye[0], eye[1], eye[2]);
    gl.uniform1f(this.u.uTime, time);
    this.runs(
      (m) => (m.alpha ?? 1) < 1 === ghosts,
      (b) => gl.uniform2f(this.u.uWinter, b.ground ? winter[0] : 0, winter[1]),
    );
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.program);
    gl.deleteProgram(this.shadowProgram);
    gl.deleteBuffer(this.instances);
    for (const b of this.batches.values()) {
      gl.deleteVertexArray(b.vao);
      gl.deleteBuffer(b.geometry);
      gl.deleteBuffer(b.paint);
    }
    this.batches.clear();
  }
}
