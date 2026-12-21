/**
 * Stand — makes map labels and bars stand upright in the 3D view. Their
 * shaders (see shaders/shared/stand.glsl) place a label's anchor on the relief
 * and lay the rest of it out flat on the screen. In the 2D view nothing
 * changes: uStandOn stays 0.
 */

import standSrc from "../shaders/shared/stand.glsl?raw";

export interface StandState {
  /** Clip (x, y, w) per tile of height. */
  up: Float32Array;
  /** Clip per tile, across and down the screen. */
  scaleX: number;
  scaleY: number;
  mapW: number;
  mapH: number;
  heightTex: WebGLTexture;
}

const UNIT = 7;

let state: StandState | null = null;
const cache = new WeakMap<
  WebGLProgram,
  Record<string, WebGLUniformLocation | null>
>();

/** Put the standing-label code into a vertex shader. */
export function withStand(src: string): string {
  return src.replace("//STAND", standSrc);
}

export function setStand(s: StandState | null): void {
  state = s;
}

export function standing(): boolean {
  return state !== null;
}

/** Set the uniforms of the program in use; call after gl.useProgram. */
export function applyStand(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
): void {
  let u = cache.get(program);
  if (u === undefined) {
    if (state === null) return; // uStandOn is 0 until first set
    u = {};
    for (const k of [
      "uStandOn",
      "uStandUp",
      "uStandScale",
      "uStandMap",
      "uStandHeight",
    ]) {
      u[k] = gl.getUniformLocation(program, k);
    }
    cache.set(program, u);
  }
  gl.uniform1i(u.uStandHeight, UNIT);
  gl.uniform1f(u.uStandOn, state === null ? 0 : 1);
  if (state === null) return;
  gl.uniform3f(u.uStandUp, state.up[0], state.up[1], state.up[2]);
  gl.uniform2f(u.uStandScale, state.scaleX, state.scaleY);
  gl.uniform2f(u.uStandMap, state.mapW, state.mapH);
  gl.activeTexture(gl.TEXTURE0 + UNIT);
  gl.bindTexture(gl.TEXTURE_2D, state.heightTex);
  gl.activeTexture(gl.TEXTURE0);
}
