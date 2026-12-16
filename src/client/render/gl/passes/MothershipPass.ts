/**
 * MothershipPass — Frente Orbital: the aliens arriving. When the mothership
 * shows up (an "alien_incoming" event), a flying saucer comes down out of
 * the sky over every landing site, hovers there beaming the aliens down
 * with a green tractor beam, then climbs away once they've landed. Drawn
 * procedurally (shaders/mothership) above everything else on the map.
 * Purely cosmetic; the landing itself happens in the simulation.
 */

import { frenteFx, FxMothership } from "../../FrenteFx";
import { createProgram } from "../utils/GlUtils";

import fragSrc from "../shaders/mothership/mothership.frag.glsl?raw";
import vertSrc from "../shaders/mothership/mothership.vert.glsl?raw";

const MAX_QUADS = 64;
const FLOATS = 14; // box(4) sites(4) params(4) layer(2)
/** Coming down out of the sky. */
const DESCEND_MS = 2600;
/** Climbing away after the landing. */
const LEAVE_MS = 2600;
/** Each saucer a little after the one before. */
const STAGGER_MS = 260;

export interface SaucerFrame {
  site: { x: number; y: number };
  ship: { x: number; y: number };
  size: number;
  /** 1 on the ground's level, larger while high in the sky. */
  scale: number;
  alpha: number;
  beam: number;
}

const ease = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/** Where saucer `i` of a mothership event is `now` ms, or null once gone. */
export function saucerFrame(
  m: FxMothership,
  i: number,
  now: number,
): SaucerFrame | null {
  const site = m.sites[i];
  const t = now - m.at - i * STAGGER_MS;
  const landAt = Math.max(m.descent, DESCEND_MS + 400);
  if (t < 0 || t > landAt + LEAVE_MS) return null;
  // Height: 1 high in the sky, 0 hovering just above the site.
  let h: number;
  let beam: number;
  if (t < DESCEND_MS) {
    h = 1 - ease(t / DESCEND_MS);
    beam = 0;
  } else if (t < landAt) {
    h = 0;
    beam = ease((t - DESCEND_MS) / 500);
  } else {
    const k = (t - landAt) / LEAVE_MS;
    h = ease(k * 1.2);
    // A last bright flash as they touch down, then the beam cuts off.
    beam = Math.max(0, 1 - k * 3) * (1 + 0.6 * Math.max(0, 1 - k * 8));
  }
  // Hover a little above the site so the beam shows; in from the north-west.
  const hover = m.size * 1.3;
  const ship = {
    x: site.x - h * m.size * 9 + Math.sin(now / 700 + i) * m.size * 0.05,
    y:
      site.y -
      hover -
      h * m.size * 12 +
      Math.sin(now / 500 + i * 2) * m.size * 0.08,
  };
  const fadeIn = Math.min(1, t / 700);
  const fadeOut =
    t > landAt ? 1 - ease((t - landAt - LEAVE_MS * 0.4) / (LEAVE_MS * 0.6)) : 1;
  return {
    site,
    ship,
    size: m.size,
    scale: 1 + h * 3,
    alpha: fadeIn * fadeOut,
    beam,
  };
}

/** How long a mothership event shows (ms). */
export function mothershipDuration(m: FxMothership): number {
  return (
    Math.max(m.descent, DESCEND_MS + 400) +
    LEAVE_MS +
    m.sites.length * STAGGER_MS
  );
}

export class MothershipPass {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private quad: WebGLBuffer;
  private inst: WebGLBuffer;
  private data = new Float32Array(MAX_QUADS * FLOATS);
  private uCamera: WebGLUniformLocation;
  private uTime: WebGLUniformLocation;
  private uNight: WebGLUniformLocation;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createProgram(gl, vertSrc, fragSrc, "MothershipPass");
    this.uCamera = gl.getUniformLocation(this.program, "uCamera")!;
    this.uTime = gl.getUniformLocation(this.program, "uTime")!;
    this.uNight = gl.getUniformLocation(this.program, "uNight")!;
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
    const sizes = [4, 4, 4, 2];
    let off = 0;
    sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, n, gl.FLOAT, false, stride, off * 4);
      gl.vertexAttribDivisor(i + 1, 1);
      off += n;
    });
    gl.bindVertexArray(null);
  }

  draw(cameraMatrix: Float32Array): void {
    const list = frenteFx.motherships;
    if (list.length === 0) return;
    const now = performance.now();
    frenteFx.motherships = list.filter(
      (m) => now - m.at < mothershipDuration(m),
    );
    let n = 0;
    // Shadows and beams first, then the saucers over them.
    for (const layer of [0, 1]) {
      for (const m of frenteFx.motherships) {
        for (let i = 0; i < m.sites.length && n < MAX_QUADS; i++) {
          const f = saucerFrame(m, i, now);
          if (f === null || f.alpha <= 0) continue;
          const o = n * FLOATS;
          if (layer === 0) {
            const r = f.size * 2.6;
            this.data[o] = Math.min(f.site.x, f.ship.x) - r;
            this.data[o + 1] = Math.min(f.site.y, f.ship.y) - r;
            this.data[o + 2] = Math.max(f.site.x, f.ship.x) + r;
            this.data[o + 3] = f.site.y + r;
          } else {
            const w = f.size * f.scale * 1.25;
            this.data[o] = f.ship.x - w;
            this.data[o + 1] = f.ship.y - w * 0.7;
            this.data[o + 2] = f.ship.x + w;
            this.data[o + 3] = f.ship.y + w * 0.55;
          }
          this.data[o + 4] = f.site.x;
          this.data[o + 5] = f.site.y;
          this.data[o + 6] = f.ship.x;
          this.data[o + 7] = f.ship.y;
          this.data[o + 8] = f.size;
          this.data[o + 9] = f.scale;
          this.data[o + 10] = f.alpha;
          this.data[o + 11] = f.beam;
          this.data[o + 12] = layer;
          this.data[o + 13] = i * 1.7;
          n++;
        }
      }
    }
    if (n === 0) return;

    const gl = this.gl;
    gl.useProgram(this.program);
    gl.uniformMatrix3fv(this.uCamera, false, cameraMatrix);
    gl.uniform1f(this.uTime, now / 1000);
    gl.uniform1f(this.uNight, frenteFx.night);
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
