/**
 * FalloutMist — what hangs over radioactive ground in the 3D view: low green
 * fog creeping along the soil and glowing specks rising out of it. The ground
 * itself is painted by TerritoryPass. Nothing is remembered between frames
 * but where the fallout on screen is, looked up again a few times a second.
 */

import { FALLOUT_BIT } from "../gl/utils/TileCodec";
import type { Particles } from "./Particles";
import type { Projection3D } from "./View3D";
import { unproject } from "./View3D";

/** Device px per tile between which the mist fades in as you zoom in. */
const FADE_FROM = 1.6;
const FADE_TO = 4;
const LOOKUP_MS = 300;
/** Most fog banks at full detail; each brings two specks. */
const MAX_SPOTS = 150;

interface Spot {
  x: number;
  y: number;
  seed: number;
}

function hash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export class FalloutMist {
  private tiles: Uint16Array | null = null;
  private em: Float32Array = new Float32Array(0);
  private emCount = 0;
  private spots: Spot[] = [];
  private spacing = 4;
  private lookedAt = -Infinity;

  constructor(
    private mapW: number,
    private mapH: number,
    private heightAt: (x: number, y: number) => number,
  ) {}

  setTiles(tiles: Uint16Array | null, em: Float32Array, count: number): void {
    this.tiles = tiles;
    this.em = em;
    this.emCount = count;
  }

  /** Is this tile radioactive (and not the railgun's blue EM zone)? */
  private hot(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.mapW || y >= this.mapH) return false;
    const t = this.tiles![Math.floor(y) * this.mapW + Math.floor(x)];
    if ((t & FALLOUT_BIT) === 0) return false;
    for (let i = 0; i < this.emCount; i++) {
      const dx = x - this.em[i * 3];
      const dy = y - this.em[i * 3 + 1];
      const r = this.em[i * 3 + 2];
      if (dx * dx + dy * dy <= r * r) return false;
    }
    return true;
  }

  /** Find the fallout on screen, on a grid fixed to the map. */
  private look(p: Projection3D, most: number): void {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [nx, ny] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const q = unproject(p, nx, ny, 0);
      x0 = Math.min(x0, q.x);
      x1 = Math.max(x1, q.x);
      y0 = Math.min(y0, q.y);
      y1 = Math.max(y1, q.y);
    }
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(this.mapW, x1);
    y1 = Math.min(this.mapH, y1);
    this.spots.length = 0;
    if (x1 <= x0 || y1 <= y0) return;
    // Powers of two, so zooming keeps the grid's points where they were.
    let step = 3;
    while (((x1 - x0) / step) * ((y1 - y0) / step) > most * 8) step *= 2;
    this.spacing = step;
    const found = this.spots;
    for (let j = Math.floor(y0 / step); j <= y1 / step; j++) {
      for (let i = Math.floor(x0 / step); i <= x1 / step; i++) {
        const seed = hash(i, j);
        const x = (i + 0.15 + 0.7 * seed) * step;
        const y = (j + 0.15 + 0.7 * hash(j, i + 77)) * step;
        if (this.hot(x, y)) found.push({ x, y, seed });
      }
    }
    if (found.length > most) {
      found.sort((a, b) => a.seed - b.seed);
      found.length = most;
    }
  }

  draw(
    out: Particles,
    p: Projection3D,
    pxPerTile: number,
    time: number,
    detail: number,
  ): void {
    if (this.tiles === null) return;
    const near = Math.min(
      1,
      Math.max(0, (pxPerTile - FADE_FROM) / (FADE_TO - FADE_FROM)),
    );
    if (near <= 0) return;
    const now = performance.now();
    if (now - this.lookedAt > LOOKUP_MS) {
      this.lookedAt = now;
      this.look(p, Math.round(MAX_SPOTS * Math.min(1, detail)));
    }
    const wide = this.spacing;
    for (const s of this.spots) {
      const h = this.heightAt(s.x, s.y);
      const drift = time * 0.16 + s.seed * 6.28;
      const breath = 0.7 + 0.3 * Math.sin(time * 0.9 + s.seed * 40);
      out.still(
        s.x + Math.cos(drift) * wide * 0.45,
        s.y + Math.sin(drift * 0.8) * wide * 0.3,
        h + 0.35 + wide * 0.06,
        wide * (0.85 + 0.5 * s.seed),
        [0.5, 0.86, 0.34],
        0.27 * near * breath,
        0.2,
        s.seed,
      );
      for (let k = 0; k < 2; k++) {
        const a = (s.seed * (17 + k * 29)) % 1;
        const rise = (time * (0.11 + 0.1 * a) + a * 5) % 1;
        out.still(
          s.x + (a - 0.5) * wide * 1.6 + Math.sin(time * 0.8 + a * 30) * 0.35,
          s.y + (((a * 7.3) % 1) - 0.5) * wide * 1.6,
          h + 0.2 + rise * 3.6,
          0.11 + 0.08 * a,
          [0.62, 1, 0.3],
          0.9 * near * Math.min(1, rise * 6) * (1 - rise),
          1,
          a,
        );
      }
    }
  }
}
