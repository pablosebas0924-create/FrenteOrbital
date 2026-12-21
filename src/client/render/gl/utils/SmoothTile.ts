/** Rounded territory edges for the 3D view (shaders/shared/smooth-tile.glsl). */

import { view3d } from "../../three/View3D";
import smoothSrc from "../shaders/shared/smooth-tile.glsl?raw";

const cache = new WeakMap<WebGLProgram, WebGLUniformLocation | null>();

export function withSmoothTile(src: string): string {
  return src.replace("//SMOOTH", smoothSrc);
}

/** Call after gl.useProgram. */
export function applySmoothTile(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
): void {
  let u = cache.get(program);
  if (u === undefined) {
    u = gl.getUniformLocation(program, "uSmooth");
    cache.set(program, u);
  }
  gl.uniform1f(u, view3d.smooth ? 1 : 0);
}
