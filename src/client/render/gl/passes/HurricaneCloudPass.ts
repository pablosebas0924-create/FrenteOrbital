/**
 * HurricaneCloudPass — Frente Orbital: hurricanes drawn as real storm clouds
 * seen from orbit (spiral bands, a clear eye, a dense overcast and lightning
 * inside). Drawn above everything else on the map with normal alpha
 * blending, so the territory, structures, units and names under the storm
 * can't be made out. Purely cosmetic; the storm itself lives in the
 * simulation and reaches the client through frenteFx.hurricanes.
 */

import { deviceProfile } from "../../../DeviceProfile";
import { cloudStorms, frenteFx, STORM_ID_BASE } from "../../FrenteFx";
import { createProgram } from "../utils/GlUtils";

import fragSrc from "../shaders/hurricane/hurricane.frag.glsl?raw";
import vertSrc from "../shaders/hurricane/hurricane.vert.glsl?raw";

const MAX_STORMS = 16;
const FLOATS = 5; // x, y, radius, strength, seed

interface Shown {
  x: number;
  y: number;
  radius: number;
  strength: number;
}

export class HurricaneCloudPass {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private quad: WebGLBuffer;
  private inst: WebGLBuffer;
  private data = new Float32Array(MAX_STORMS * FLOATS);
  private uCamera: WebGLUniformLocation;
  private uTime: WebGLUniformLocation;
  private uDetail: WebGLUniformLocation;
  private uNight: WebGLUniformLocation;
  private uDust: WebGLUniformLocation;
  /** What's on screen, eased toward the simulation's (it moves in steps). */
  private shown = new Map<number, Shown>();
  private last = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createProgram(gl, vertSrc, fragSrc, "HurricaneCloudPass");
    this.uCamera = gl.getUniformLocation(this.program, "uCamera")!;
    this.uTime = gl.getUniformLocation(this.program, "uTime")!;
    this.uDetail = gl.getUniformLocation(this.program, "uDetail")!;
    this.uNight = gl.getUniformLocation(this.program, "uNight")!;
    this.uDust = gl.getUniformLocation(this.program, "uDust")!;
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.inst = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    const stride = FLOATS * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
  }

  draw(cameraMatrix: Float32Array): void {
    const storms = cloudStorms();
    if (storms.length === 0) {
      this.shown.clear();
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.25, (now - (this.last || now)) / 1000);
    this.last = now;
    const k = 1 - Math.exp(-dt * 4);
    const alive = new Set<number>();
    let n = 0;
    for (const h of storms) {
      if (n >= MAX_STORMS) break;
      alive.add(h.id);
      // Engine strength runs 0–100.
      const target = {
        x: h.x + 0.5,
        y: h.y + 0.5,
        radius: Math.max(4, h.radius),
        strength: Math.min(1, Math.max(0, h.strength / 100)),
      };
      let s = this.shown.get(h.id);
      if (s === undefined) {
        s = { ...target, radius: target.radius * 0.3 };
        this.shown.set(h.id, s);
      }
      s.x += (target.x - s.x) * k;
      s.y += (target.y - s.y) * k;
      s.radius += (target.radius - s.radius) * k;
      s.strength += (target.strength - s.strength) * k;
      const o = n * FLOATS;
      this.data[o] = s.x;
      this.data[o + 1] = s.y;
      this.data[o + 2] = s.radius;
      this.data[o + 3] = s.strength;
      // Seeds of 200+ draw an ordinary storm (a thunderstorm, no eye).
      this.data[o + 4] =
        ((h.id * 7.31) % 97) + (h.id >= STORM_ID_BASE ? 200 : 0);
      n++;
    }
    for (const id of this.shown.keys()) {
      if (!alive.has(id)) this.shown.delete(id);
    }
    if (n === 0) return;

    const gl = this.gl;
    gl.useProgram(this.program);
    gl.uniformMatrix3fv(this.uCamera, false, cameraMatrix);
    gl.uniform1f(this.uTime, now / 1000);
    gl.uniform1f(this.uDetail, deviceProfile().fxDetail);
    gl.uniform1f(this.uNight, frenteFx.night);
    // On Mars the storms are dust: ochre, hazy, no lightning.
    gl.uniform1f(this.uDust, frenteFx.planet === "mars" ? 1 : 0);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, n * FLOATS);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.program);
    gl.deleteBuffer(this.quad);
    gl.deleteBuffer(this.inst);
    gl.deleteVertexArray(this.vao);
  }
}
