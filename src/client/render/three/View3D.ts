/**
 * View3D — Frente Orbital: the math of the 3D view, shared by the renderer
 * (which draws with it) and TransformHandler (which turns clicks into tiles).
 * No GL and no DOM here.
 *
 * The camera looks at a map position from the south, tilted away from the
 * vertical. Zoomed far out it is almost overhead, a map seen from orbit; it
 * leans over as the player zooms in. World space is the map's: +x east, +y
 * south, in tiles, plus a height h in tiles. The flat ground (h = 0) projects
 * through a plain 3×3 matrix (a homography), so every 2D pass that draws with
 * `uCamera` lands on the tilted ground unchanged; a height adds `up * h`.
 */

import type { Planet } from "@openfront/engine-api/game/FrenteMaps";

/** Vertical field of view. */
const FOV = (38 * Math.PI) / 180;
const TAN_HALF = Math.tan(FOV / 2);
/** Lean of the camera (radians from vertical), zoomed out and zoomed in. */
const TILT_FAR = (14 * Math.PI) / 180;
const TILT_NEAR = (52 * Math.PI) / 180;
/** Zoom (CSS px per tile) between which the camera leans over. */
const ZOOM_FAR = 0.6;
const ZOOM_NEAR = 6;

/** The ground picture reaches this much further below the screen's edge. */
export const GROUND_OVERSCAN = 0.22;

export interface Projection3D {
  /** Ground plane → clip (x, y, w), column-major, as uCamera. */
  ground: Float32Array;
  /** Clip (x, y, w) each tile of height adds. */
  up: Float32Array;
  /** World (x, y, h, 1) → clip, column-major mat4 with depth. */
  viewProj: Float32Array;
  /** Camera position (x, y, h). */
  eye: Float32Array;
  /** Distance from the camera to the point it looks at, in tiles. */
  dist: number;
  tilt: number;
  /** Clip y per tile straight up the screen (as ground[0] is across). */
  scaleY: number;
}

export function createProjection(): Projection3D {
  return {
    ground: new Float32Array(9),
    up: new Float32Array(3),
    viewProj: new Float32Array(16),
    eye: new Float32Array(3),
    dist: 1,
    tilt: 0,
    scaleY: 1,
  };
}

/** How far the camera leans at a zoom given in CSS pixels per tile. */
export function tiltForZoom(cssZoom: number): number {
  const t =
    (Math.log(Math.max(1e-3, cssZoom)) - Math.log(ZOOM_FAR)) /
    (Math.log(ZOOM_NEAR) - Math.log(ZOOM_FAR));
  const c = Math.min(1, Math.max(0, t));
  return TILT_FAR + (TILT_NEAR - TILT_FAR) * c * c * (3 - 2 * c);
}

/**
 * Fill `out` for a camera centred on (cx, cy). zoom, w and h may be in CSS or
 * device pixels as long as they agree; cssZoom sets the lean.
 */
export function project(
  out: Projection3D,
  cx: number,
  cy: number,
  zoom: number,
  w: number,
  h: number,
  cssZoom: number,
): Projection3D {
  const tilt = tiltForZoom(cssZoom);
  const s = Math.sin(tilt);
  const c = Math.cos(tilt);
  const d = h / 2 / zoom / TAN_HALF;
  const sx = (2 * zoom) / w;
  const sy = (2 * zoom) / h;
  const g = out.ground;
  g[0] = sx;
  g[1] = 0;
  g[2] = 0;
  g[3] = 0;
  g[4] = -c * sy;
  g[5] = -s / d;
  g[6] = -cx * sx;
  g[7] = c * cy * sy;
  g[8] = 1 + (s * cy) / d;
  out.up[0] = 0;
  out.up[1] = s * sy;
  out.up[2] = -c / d;
  // Depth: w is the distance along the view axis over d.
  const near = 0.04;
  const far = 12;
  const a = (far + near) / (far - near);
  const b = (-2 * far * near) / (far - near);
  const m = out.viewProj;
  m[0] = g[0];
  m[1] = g[1];
  m[2] = a * g[2];
  m[3] = g[2];
  m[4] = g[3];
  m[5] = g[4];
  m[6] = a * g[5];
  m[7] = g[5];
  m[8] = out.up[0];
  m[9] = out.up[1];
  m[10] = a * out.up[2];
  m[11] = out.up[2];
  m[12] = g[6];
  m[13] = g[7];
  m[14] = a * g[8] + b;
  m[15] = g[8];
  out.eye[0] = cx;
  out.eye[1] = cy + d * s;
  out.eye[2] = d * c;
  out.dist = d;
  out.tilt = tilt;
  out.scaleY = sy;
  return out;
}

/** The point of the plane at height h under a clip-space position. */
export function unproject(
  p: Projection3D,
  ndcX: number,
  ndcY: number,
  h: number,
): { x: number; y: number } {
  const g = p.ground;
  // ndcY * w = clipY, both linear in y at a fixed height.
  const y0 = g[7] + p.up[1] * h;
  const w0 = g[8] + p.up[2] * h;
  const y = (ndcY * w0 - y0) / (g[4] - ndcY * g[5]);
  const w = g[5] * y + w0;
  return { x: (ndcX * w - g[6]) / g[0], y };
}

/** Clip-space x, y (already divided) of a world position. */
export function toNdc(
  p: Projection3D,
  x: number,
  y: number,
  h: number,
): { x: number; y: number; w: number } {
  const g = p.ground;
  const w = g[5] * y + g[8] + p.up[2] * h;
  return {
    x: (g[0] * x + g[6]) / w,
    y: (g[4] * y + g[7] + p.up[1] * h) / w,
    w,
  };
}

/** `ground` for a plane at height h (clouds, a storm's lightning). */
export function planeAt(
  p: Projection3D,
  h: number,
  out: Float32Array,
): Float32Array {
  out.set(p.ground);
  out[6] += p.up[0] * h;
  out[7] += p.up[1] * h;
  out[8] += p.up[2] * h;
  return out;
}

/**
 * `ground` for the ground picture: the same view on a canvas that reaches
 * GROUND_OVERSCAN of the screen's height further down, so ground that hills
 * lift into view has a picture to show.
 */
export function overscanned(m: Float32Array, out: Float32Array): Float32Array {
  const a = 1 / (1 + GROUND_OVERSCAN);
  const b = GROUND_OVERSCAN / (1 + GROUND_OVERSCAN);
  out.set(m);
  for (let i = 0; i < 9; i += 3) out[i + 1] = a * m[i + 1] + b * m[i + 2];
  return out;
}

const STORAGE_KEY = "frenteOrbitalView3D";

/** Live state of the 3D view. `active` only while a 3D game is drawing. */
export const view3d = {
  active: false,
  planet: "earth" as Planet,
  /** Tiles a thing one tile up looks shifted north on the flat map. */
  skew: 0,
  /**
   * Tile a ship or plane looks to be over as drawn, for its health bar
   * (null: where the game has it).
   */
  drawnAt: (_id: number): readonly [number, number] | null => null,
  /** Territories and borders with rounded edges instead of square tiles. */
  smooth: false,
  /** Ground height at a map position, in tiles (0 on water). */
  heightAt: (_x: number, _y: number): number => 0,
};

/** The player's choice; the 3D view is on unless they turned it off. */
export function view3dEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setView3dEnabled(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  if (view3dReady) view3d.active = on;
}

let view3dReady = false;

/** The renderer has (or no longer has) what it needs to draw in 3D. */
export function setView3dReady(ready: boolean): void {
  view3dReady = ready;
  view3d.active = ready && view3dEnabled();
  if (!ready) {
    view3d.heightAt = () => 0;
    view3d.drawnAt = () => null;
  }
}

/** Map position under a clip-space point, following the hills. */
export function pickGround(
  p: Projection3D,
  ndcX: number,
  ndcY: number,
): { x: number; y: number } {
  let q = unproject(p, ndcX, ndcY, 0);
  for (let i = 0; i < 4; i++) {
    q = unproject(p, ndcX, ndcY, view3d.heightAt(q.x, q.y));
  }
  return q;
}
