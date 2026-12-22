/**
 * Name plates give way as the camera comes closer: a name fades with its own
 * size on the screen (a big nation's fills it first) and, for the small ones,
 * with the zoom. Never quite to nothing, and back again on the way out.
 */

import type { RenderSettings } from "../../RenderSettings";
import { renderDpr } from "../../utils/Dpr";

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / Math.max(1e-6, b - a));
  return t * t * (3 - 2 * t);
};

/**
 * The shaders' uZoomFade: the name size (in clip units, like their
 * screenSize) where fading starts and ends, how far the zoom alone fades
 * every name, and what is left of a faded one. `width` in CSS pixels.
 */
export function zoomFade(
  camera: ArrayLike<number>,
  width: number,
  ns: RenderSettings["name"],
): [number, number, number, number] {
  const scale = Math.hypot(camera[0], camera[1]);
  const clip = 2 / Math.max(1, width);
  return [
    ns.zoomFadeStartPx * clip,
    ns.zoomFadeEndPx * clip,
    smoothstep(ns.zoomFadeStart, ns.zoomFadeEnd, scale / clip),
    ns.zoomFadeAlpha,
  ];
}

/** What the shaders make of it for a name of this size. */
export function fadedAlpha(
  [start, end, zoom, least]: readonly [number, number, number, number],
  screenSize: number,
): number {
  const gone = Math.max(zoom, smoothstep(start, end, screenSize));
  return 1 + (least - 1) * gone;
}

/** Put the fade's code into a name shader. */
export function withZoomFade(src: string): string {
  return src.replace(
    "//ZOOMFADE",
    `uniform vec4 uZoomFade; // see NameFade.ts
float zoomFade(float screenSize, float least) {
  float gone = max(uZoomFade.z, smoothstep(uZoomFade.x, uZoomFade.y, screenSize));
  return mix(1.0, least, gone);
}`,
  );
}

const locations = new WeakMap<WebGLProgram, WebGLUniformLocation | null>();

/** Set the uniform of the program in use. */
export function applyZoomFade(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  camera: Float32Array,
  ns: RenderSettings["name"],
): void {
  let at = locations.get(program);
  if (at === undefined) {
    at = gl.getUniformLocation(program, "uZoomFade");
    locations.set(program, at);
  }
  const width = gl.drawingBufferWidth / renderDpr();
  gl.uniform4fv(at, zoomFade(camera, width, ns));
}
