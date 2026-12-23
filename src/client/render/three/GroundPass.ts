/**
 * GroundPass — the land and sea of the 3D view. `drawPicture` paints the bare
 * ground, flat, into the ground picture (territories and borders are
 * then painted over it by the usual 2D passes); `drawRelief` lays the finished
 * picture over the hills, lit by the sun.
 */

import type { Planet } from "@openfront/engine-api/game/FrenteMaps";
import type { MapLayerPass } from "../gl/passes/MapLayerPass";
import { createProgram } from "../gl/utils/GlUtils";
import type { HeightField } from "./HeightField";
import { createNoiseTexture } from "./HeightField";
import type { Light } from "./Light";
import { SUN, withLight } from "./Light";
import groundFrag from "./shaders/ground.frag.glsl?raw";
import screenVert from "./shaders/screen.vert.glsl?raw";
import terrainFrag from "./shaders/terrain.frag.glsl?raw";
import terrainVert from "./shaders/terrain.vert.glsl?raw";

const PLANETS: Record<Planet, number> = { earth: 0, moon: 1, mars: 2 };

export interface GroundFrame {
  /** World → clip of the ground picture, and back. */
  ground: Float32Array;
  inverse: Float32Array;
  viewProj: Float32Array;
  eye: Float32Array;
  /** Device pixels per tile at the middle of the screen. */
  pxPerTile: number;
  time: number;
  planet: Planet;
  night: number;
  /** The Christmas edition: the north lies under snow. */
  winter: boolean;
}

/** Inverse of a column-major mat3. */
export function invert3(m: Float32Array, out: Float32Array): Float32Array {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const k = 1 / (a * A + b * B + c * C);
  out[0] = A * k;
  out[1] = (c * h - b * i) * k;
  out[2] = (b * f - c * e) * k;
  out[3] = B * k;
  out[4] = (a * i - c * g) * k;
  out[5] = (c * d - a * f) * k;
  out[6] = C * k;
  out[7] = (b * g - a * h) * k;
  out[8] = (a * e - b * d) * k;
  return out;
}

export class GroundPass {
  private picture: WebGLProgram;
  private relief: WebGLProgram;
  private noiseTex: WebGLTexture;
  private blankTex: WebGLTexture;
  private blankU8: WebGLTexture;
  private smooth: WebGLSampler;
  private emptyVao: WebGLVertexArrayObject;
  private gridVao: WebGLVertexArrayObject;
  private gridVerts: WebGLBuffer;
  private gridIndex: WebGLBuffer;
  private indices = 0;
  private gridKey = "";
  private uniforms = new Map<string, WebGLUniformLocation | null>();

  constructor(
    private gl: WebGL2RenderingContext,
    private field: HeightField,
    /** R8UI terrain bytes, one per tile. */
    private bytesTex: WebGLTexture,
    private mapW: number,
    private mapH: number,
    /** Screen pixels between the relief's grid lines. */
    private cell: number,
    private motion: boolean,
  ) {
    this.picture = createProgram(gl, screenVert, groundFrag, "GroundPass");
    this.relief = createProgram(
      gl,
      terrainVert,
      withLight(terrainFrag),
      "GroundPass.relief",
    );
    this.noiseTex = createNoiseTexture(gl);
    const blank = (internal: number, format: number) => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        internal,
        1,
        1,
        0,
        format,
        gl.UNSIGNED_BYTE,
        new Uint8Array(4),
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return t;
    };
    this.blankTex = blank(gl.RGBA8, gl.RGBA);
    this.blankU8 = blank(gl.R8UI, gl.RED_INTEGER);
    gl.bindTexture(gl.TEXTURE_2D, null);
    // The satellite layers are set up for crisp pixels; smooth them here.
    this.smooth = gl.createSampler()!;
    gl.samplerParameteri(
      this.smooth,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.samplerParameteri(this.smooth, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.samplerParameteri(this.smooth, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.samplerParameteri(this.smooth, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.emptyVao = gl.createVertexArray()!;
    this.gridVao = gl.createVertexArray()!;
    this.gridVerts = gl.createBuffer()!;
    this.gridIndex = gl.createBuffer()!;
  }

  /** Repeating noise, shared with the smoke. */
  get noise(): WebGLTexture {
    return this.noiseTex;
  }

  private loc(
    program: WebGLProgram,
    name: string,
  ): WebGLUniformLocation | null {
    const key = (program === this.picture ? "p." : "r.") + name;
    let l = this.uniforms.get(key);
    if (l === undefined) {
      l = this.gl.getUniformLocation(program, name);
      this.uniforms.set(key, l);
    }
    return l;
  }

  private bind(
    program: WebGLProgram,
    unit: number,
    name: string,
    tex: WebGLTexture,
  ): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(this.loc(program, name), unit);
  }

  /** Paint the bare ground over the whole bound target. */
  drawPicture(
    f: GroundFrame,
    land: MapLayerPass | undefined,
    water: MapLayerPass | undefined,
  ): void {
    const gl = this.gl;
    const p = this.picture;
    gl.useProgram(p);
    this.bind(p, 0, "uBytes", this.bytesTex);
    this.bind(p, 1, "uField", this.field.fieldTex);
    this.bind(p, 2, "uHeight", this.field.heightTex);
    this.bind(p, 3, "uNoise", this.noiseTex);
    this.bind(p, 4, "uLand", land?.texture ?? this.blankTex);
    this.bind(p, 5, "uWater", water?.texture ?? this.blankTex);
    const scorch = land?.destroyedTexture ?? null;
    this.bind(p, 7, "uScorch", scorch ?? this.blankU8);
    gl.bindSampler(4, this.smooth);
    gl.bindSampler(5, this.smooth);
    gl.uniform1i(this.loc(p, "uHasLand"), land ? 1 : 0);
    gl.uniform1i(this.loc(p, "uHasWater"), water ? 1 : 0);
    gl.uniform1i(this.loc(p, "uHasScorch"), scorch ? 1 : 0);
    gl.uniformMatrix3fv(this.loc(p, "uInverse"), false, f.inverse);
    gl.uniform2f(this.loc(p, "uMap"), this.mapW, this.mapH);
    gl.uniform1f(this.loc(p, "uPxPerTile"), f.pxPerTile);
    gl.uniform1f(this.loc(p, "uTime"), f.time);
    gl.uniform1f(this.loc(p, "uPeak"), this.field.max);
    gl.uniform1f(this.loc(p, "uMotion"), this.motion ? 1 : 0);
    gl.uniform1i(this.loc(p, "uPlanet"), PLANETS[f.planet]);
    gl.uniform2f(this.loc(p, "uWinter"), f.winter ? 1 : 0, this.mapH);
    gl.uniform3f(this.loc(p, "uEye"), f.eye[0], f.eye[1], f.eye[2]);
    gl.uniform3f(this.loc(p, "uSunDir"), SUN[0], SUN[1], SUN[2]);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.bindSampler(4, null);
    gl.bindSampler(5, null);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  }

  private buildGrid(w: number, h: number): void {
    const nx = Math.max(8, Math.ceil(w / this.cell));
    const ny = Math.max(8, Math.ceil(h / this.cell));
    const key = `${nx}x${ny}`;
    if (key === this.gridKey) return;
    this.gridKey = key;
    const gl = this.gl;
    const v = new Float32Array((nx + 1) * (ny + 1) * 2);
    let k = 0;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        v[k++] = i / nx;
        v[k++] = j / ny;
      }
    }
    const idx = new Uint32Array(nx * ny * 6);
    k = 0;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i;
        const b = a + nx + 1;
        idx[k++] = a;
        idx[k++] = a + 1;
        idx[k++] = b;
        idx[k++] = b;
        idx[k++] = a + 1;
        idx[k++] = b + 1;
      }
    }
    this.indices = idx.length;
    gl.bindVertexArray(this.gridVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.gridVerts);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.gridIndex);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  /** Lay the finished ground picture (w × h pixels) over the relief. */
  drawRelief(
    f: GroundFrame,
    picture: WebGLTexture,
    w: number,
    h: number,
    light: Light,
  ): void {
    const gl = this.gl;
    const p = this.relief;
    this.buildGrid(w, h);
    gl.useProgram(p);
    light.apply(p);
    this.bind(p, 0, "uPicture", picture);
    this.bind(p, 2, "uHeight", this.field.heightTex);
    this.bind(p, 3, "uNoise", this.noiseTex);
    gl.uniformMatrix3fv(this.loc(p, "uGround"), false, f.ground);
    gl.uniformMatrix3fv(this.loc(p, "uInverse"), false, f.inverse);
    gl.uniformMatrix4fv(this.loc(p, "uViewProj"), false, f.viewProj);
    gl.uniform2f(this.loc(p, "uMap"), this.mapW, this.mapH);
    gl.uniform2f(this.loc(p, "uTexel"), this.field.step, this.field.max);
    gl.uniform1f(this.loc(p, "uPxPerTile"), f.pxPerTile);
    gl.uniform1f(this.loc(p, "uTime"), f.time);
    gl.uniform1f(
      this.loc(p, "uClouds"),
      f.planet === "earth" ? 0.3 * (1 - f.night) : 0,
    );
    // Sample the relief no finer than the grid can show.
    const lod = Math.log2(
      Math.max(1, this.cell / f.pxPerTile / this.field.step / 1.5),
    );
    gl.uniform1f(this.loc(p, "uLod"), Math.min(4, lod));
    gl.bindVertexArray(this.gridVao);
    gl.drawElements(gl.TRIANGLES, this.indices, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.picture);
    gl.deleteProgram(this.relief);
    gl.deleteTexture(this.noiseTex);
    gl.deleteTexture(this.blankTex);
    gl.deleteTexture(this.blankU8);
    gl.deleteSampler(this.smooth);
    gl.deleteVertexArray(this.emptyVao);
    gl.deleteVertexArray(this.gridVao);
    gl.deleteBuffer(this.gridVerts);
    gl.deleteBuffer(this.gridIndex);
  }
}
