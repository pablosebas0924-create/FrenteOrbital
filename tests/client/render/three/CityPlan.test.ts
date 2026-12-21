import { describe, expect, test } from "vitest";
import type { CitySite } from "../../../../src/client/render/three/CityPlan";
import {
  citiesTouch,
  cityRadius,
  layoutCity,
  linkRoad,
  outline,
  planCity,
  streetDistance,
} from "../../../../src/client/render/three/CityPlan";

const site = (id: number, x: number, y: number, level: number): CitySite => ({
  id,
  x,
  y,
  level,
  seed: 1000 + id * 7919,
});
const open = () => true;
const lay = (c: CitySite, others: CitySite[] = [], free = open) =>
  layoutCity(planCity(c.seed), c, others, free);

describe("CityPlan", () => {
  test("a plan is the same every time", () => {
    expect(planCity(42)).toEqual(planCity(42));
    expect(planCity(42).lots).not.toEqual(planCity(43).lots);
  });

  test("cities grow in ground, buildings and height with their level", () => {
    let lots = 0;
    let tall = -Infinity;
    for (const level of [1, 3, 6, 10, 15]) {
      const l = lay(site(1, 500, 500, level));
      expect(l.lots.length).toBeGreaterThan(lots);
      lots = l.lots.length;
      const top = Math.max(...l.lots.map((o) => o.urban));
      expect(top).toBeGreaterThan(tall);
      tall = top;
    }
  });

  test("buildings stay inside the outline and off the streets", () => {
    for (let id = 1; id < 6; id++) {
      const c = site(id, 300, 300, 12);
      const l = lay(c);
      for (const o of l.lots) {
        const a = Math.atan2(o.y - c.y, o.x - c.x);
        expect(Math.hypot(o.x - c.x, o.y - c.y)).toBeLessThanOrEqual(
          cityRadius(12) * outline(c.seed, a) + 1e-6,
        );
        for (const s of l.streets) {
          expect(streetDistance(s, o.x, o.y)).toBeGreaterThan(
            s.w / 2 + o.size * 0.4,
          );
        }
      }
    }
  });

  test("neighbours share a road with houses and never overlap", () => {
    for (const [la, lb, d] of [
      [15, 15, 15],
      [8, 3, 18],
      [1, 1, 15],
      [15, 2, 22],
    ]) {
      const a = site(1, 400, 400, la);
      const b = site(2, 400 + d, 404, lb);
      expect(citiesTouch(a, b)).toBe(true);
      expect(linkRoad(a, b)).toEqual(linkRoad(b, a));
      const A = lay(a, [b]);
      const B = lay(b, [a]);
      for (const p of A.lots) {
        for (const q of B.lots) {
          // Half a building each: footprints are smaller than their lots.
          expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(
            (p.size + q.size) * 0.4,
          );
        }
      }
      // The whole road is built, half by either city.
      const built = [...A.streets, ...B.streets];
      for (const s of linkRoad(a, b)) {
        const mx = (s.x0 + s.x1) / 2;
        const my = (s.y0 + s.y1) / 2;
        expect(
          Math.min(...built.map((o) => streetDistance(o, mx, my))),
        ).toBeLessThan(0.7);
      }
    }
  });

  test("cities far apart don't join", () => {
    const a = site(1, 100, 100, 1);
    const b = site(2, 130, 100, 1);
    expect(citiesTouch(a, b)).toBe(false);
    expect(lay(a, [b])).toEqual(lay(a));
  });

  test("nothing is built where the ground isn't free", () => {
    const c = site(3, 200, 200, 10);
    const l = lay(c, [], ((x: number) => x < 202) as typeof open);
    expect(l.lots.length).toBeGreaterThan(10);
    for (const o of l.lots) expect(o.x).toBeLessThan(202);
    for (const s of l.streets) expect(s.x1).toBeLessThan(202);
  });
});
