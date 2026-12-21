/**
 * AlienGrowth — lays out what the aliens' colonies grow between and around
 * their buildings: tendons over the ground from each one to its nearest
 * neighbour, more and more growths as levels go up, and the living carpet
 * under it all (painted by Cities). Worked out again only when a building
 * comes, goes or gains a level; new parts creep out from where they start.
 */

import {
  UT_ALIEN_BEACON,
  UT_ALIEN_EXTRACTOR,
  UT_ALIEN_GENERATOR,
  UT_ALIEN_INCUBATOR,
  UT_ALIEN_NEST,
  UT_ALIEN_TOWER,
} from "../types";
import type { AlienModel } from "./aliens";
import { seeded } from "./MeshBuilder";
import type { ModelInstance } from "./ModelPass";

/** Model and size (tiles, at level 1) of each building. */
export const ALIEN_LOOK: Readonly<
  Record<string, { model: AlienModel; size: number }>
> = {
  [UT_ALIEN_NEST]: { model: "alienNest", size: 11 },
  [UT_ALIEN_INCUBATOR]: { model: "alienIncubator", size: 7.5 },
  [UT_ALIEN_EXTRACTOR]: { model: "alienExtractor", size: 7 },
  [UT_ALIEN_TOWER]: { model: "alienTower", size: 7.5 },
  [UT_ALIEN_GENERATOR]: { model: "alienGenerator", size: 7.5 },
  [UT_ALIEN_BEACON]: { model: "alienBeacon", size: 7 },
};

/** Tendons reach neighbours this far off (tiles). */
const REACH = 48;
const SEGMENT = 1.5;
/** Tiles a second new tendons creep. */
const CREEP = 9;

export interface Grown {
  id: number;
  type: string;
  ownerID: number;
  x: number;
  y: number;
  level: number;
}

export function alienSize(type: string, level: number): number {
  return (ALIEN_LOOK[type]?.size ?? 8) * (0.85 + 0.13 * level);
}

/** The pairs joined by tendons: a tree, so every colony hangs together. */
export function joinColony(all: readonly Grown[]): [Grown, Grown][] {
  const pairs: [Grown, Grown][] = [];
  const left = new Set(all);
  while (left.size > 0) {
    const [first] = left;
    left.delete(first);
    const joined = [first];
    for (;;) {
      let best: [Grown, Grown] | null = null;
      let near = REACH;
      for (const a of joined) {
        for (const b of left) {
          if (b.ownerID !== a.ownerID) continue;
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < near) {
            near = d;
            best = [a, b];
          }
        }
      }
      if (best === null) break;
      pairs.push(best);
      joined.push(best[1]);
      left.delete(best[1]);
    }
  }
  return pairs;
}

interface Part {
  m: ModelInstance;
  size: number;
  /** When it starts to come up. */
  at: number;
}

export class AlienGrowth {
  private parts: Part[] = [];
  /** Patches of the living carpet: x, y, radius. */
  private patches: number[] = [];
  private known = new Map<string, number>();
  private last = "";

  constructor(
    private heightAt: (x: number, y: number) => number,
    private dry: (x: number, y: number) => boolean,
  ) {}

  /** The colonies' buildings as they are now. */
  update(all: readonly Grown[], now: number): void {
    const key = all.map((g) => `${g.id}:${g.level}:${g.ownerID}`).join();
    if (key === this.last) return;
    const first = this.last === "";
    this.last = key;
    const before = this.known;
    this.known = new Map();
    this.parts = [];
    this.patches = [];
    /** When a part with this key began to grow. */
    const since = (k: string, delay: number): number => {
      const at = before.get(k) ?? (first ? -Infinity : now + delay);
      this.known.set(k, at);
      return at;
    };
    for (const g of all) {
      const size = alienSize(g.type, g.level);
      this.patches.push(g.x, g.y, size * 1.05 + 1.5);
      this.growths(g, size, since);
    }
    for (const [a, b] of joinColony(all)) this.tendon(a, b, since);
  }

  private growths(
    g: Grown,
    size: number,
    since: (k: string, delay: number) => number,
  ): void {
    // Always the same places, the first ones first.
    const rnd = seeded(g.id * 7919 + 13);
    const n = 3 + g.level * 3;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + rnd();
      const d = size * (0.52 + 0.055 * i * (0.6 + rnd() * 0.5));
      const s = 0.7 + rnd() * 0.9;
      const kind = rnd() < 0.55 ? "alienPod0" : "alienPod1";
      const seed = rnd();
      const x = g.x + Math.cos(a) * d;
      const y = g.y + Math.sin(a) * d;
      if (!this.dry(x, y)) continue;
      this.parts.push({
        size: s,
        at: since(`${g.id}/${i}`, i * 160),
        m: this.instance(kind, x, y, seed, a),
      });
      if (i % 3 === 0) this.patches.push(x, y, 2.6);
    }
  }

  private tendon(
    a: Grown,
    b: Grown,
    since: (k: string, delay: number) => number,
  ): void {
    const rnd = seeded(a.id * 31 + b.id * 17);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    const n = Math.max(2, Math.round(l / SEGMENT));
    const w1 = (rnd() - 0.5) * 0.24 * l;
    const w2 = (rnd() - 0.5) * 0.2 * l;
    const at = (t: number): [number, number, number] => {
      const o = w1 * Math.sin(Math.PI * t) + w2 * Math.sin(2 * Math.PI * t);
      const x = a.x + dx * t - (dy / l) * o;
      const y = a.y + dy * t + (dx / l) * o;
      return [x, y, this.heightAt(x, y)];
    };
    for (let i = 0; i < n; i++) {
      const [x0, y0, h0] = at(i / n);
      const [x1, y1, h1] = at((i + 1) / n);
      const run = Math.hypot(x1 - x0, y1 - y0);
      const x = (x0 + x1) / 2;
      const y = (y0 + y1) / 2;
      const m = this.instance("alienVein", x, y, (i * 0.09) % 1, 0);
      m.h = (h0 + h1) / 2 + 0.06;
      m.yaw = Math.atan2(y1 - y0, x1 - x0);
      m.pitch = Math.atan2(h1 - h0, run);
      this.parts.push({
        m,
        size: Math.hypot(run, h1 - h0) * 1.04,
        at: since(`${a.id}-${b.id}/${i}`, ((i * SEGMENT) / CREEP) * 1000),
      });
      if (i % 2 === 0) this.patches.push(x, y, 2.2);
    }
  }

  private instance(
    model: AlienModel,
    x: number,
    y: number,
    seed: number,
    yaw: number,
  ): ModelInstance {
    return {
      model,
      x,
      y,
      h: this.heightAt(x, y),
      scale: 1,
      yaw,
      r: 0.5,
      g: 1,
      b: 0.4,
      seed,
    };
  }

  /** Add everything grown and on screen to the list. */
  place(
    list: ModelInstance[],
    visible: (x: number, y: number, h: number, r: number) => boolean,
    now: number,
  ): void {
    for (const p of this.parts) {
      const t = Math.min(1, (now - p.at) / 900);
      if (t <= 0 || !visible(p.m.x, p.m.y, p.m.h, 2)) continue;
      p.m.scale = p.size * (0.15 + 0.85 * t * (2 - t));
      list.push(p.m);
    }
  }

  eachPatch(add: (x: number, y: number, r: number) => void): void {
    for (let i = 0; i < this.patches.length; i += 3) {
      add(this.patches[i], this.patches[i + 1], this.patches[i + 2]);
    }
  }
}
