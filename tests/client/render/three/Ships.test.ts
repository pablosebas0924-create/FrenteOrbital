import { describe, expect, test } from "vitest";
import type { LandAt, Ship } from "../../../../src/client/render/three/Ships";
import {
  berth,
  hullGap,
  HULLS,
  keepClear,
  launchShip,
  ROUTE_AHEAD,
  sail,
} from "../../../../src/client/render/three/Ships";

const DT = 1 / 60;
const sea = () => false;

describe("Ships", () => {
  test("gathers way and brakes gradually", () => {
    const s = launchShip(1, HULLS.warship, 11, 0, 0, 0);
    let last = 0;
    let top = 0;
    let gx = 0;
    for (let i = 0; i < 1200; i++) {
      const pace = i < 600 ? 10 : 0;
      gx += pace * DT;
      sail(s, gx, 0, pace, i * DT, DT);
      const change = Math.abs(s.speed - last);
      expect(change).toBeLessThanOrEqual(HULLS.warship.brake * DT + 1e-9);
      last = s.speed;
      top = Math.max(top, s.speed);
    }
    expect(top).toBeGreaterThan(8);
    expect(s.speed).toBeLessThan(0.5);
    // It ends up where the game has it.
    expect(Math.hypot(s.x - gx, s.y)).toBeLessThan(0.6);
  });

  test("bigger ships turn wider, and none spins on the spot", () => {
    const turn = (hull: (typeof HULLS)[keyof typeof HULLS], len: number) => {
      const s = launchShip(1, hull, len, 0, 0, 0);
      let gx = 0;
      let gy = 0;
      let fastest = 0;
      for (let i = 0; i < 900; i++) {
        if (i < 300) gx += 8 * DT;
        else gy += 8 * DT;
        const yaw = s.yaw;
        sail(s, gx, gy, 8, 0, DT);
        fastest = Math.max(fastest, Math.abs(s.yaw - yaw) / DT);
      }
      expect(s.yaw).toBeCloseTo(Math.PI / 2, 0);
      return fastest;
    };
    const boat = turn(HULLS.boat, 6.5);
    const carrier = turn(HULLS.carrier, 18);
    expect(carrier).toBeLessThan(boat);
    expect(carrier).toBeLessThan(1);
  });

  test("hulls never overlap, not even on one tile", () => {
    const make = (): Ship[] => [
      launchShip(1, HULLS.carrier, 18, 50, 50, 0),
      launchShip(2, HULLS.carrier, 18, 50, 50, 0),
      launchShip(3, HULLS.warship, 11, 50, 50, 1.2),
      launchShip(4, HULLS.cargo, 8.5, 53, 49, 2),
      launchShip(5, HULLS.boat, 6.5, 47, 51, -1),
    ];
    const ships = make();
    for (let i = 0; i < 240; i++) keepClear(ships, sea, DT);
    for (const a of ships) {
      for (const b of ships) {
        if (a.id >= b.id) continue;
        expect(hullGap(a, b)).toBeGreaterThan(berth(a, b) * 0.85);
      }
    }
  });

  test("two ships that meet head on pass each other", () => {
    const a = launchShip(1, HULLS.warship, 11, 0, 0, 0);
    const b = launchShip(2, HULLS.carrier, 18, 60, 0.5, Math.PI);
    for (let i = 0; i < 480; i++) {
      const t = i * DT;
      sail(a, t * 9, 0, 9, t, DT);
      sail(b, 60 - t * 9, 0.5, 9, t, DT);
      keepClear([a, b], sea, DT);
      expect(hullGap(a, b)).toBeGreaterThan(berth(a, b) * 0.85);
    }
  });

  test("the hull stays off the shore, and shrinks in a narrow canal", () => {
    const shore = (_x: number, y: number) => y < 0;
    const s = launchShip(1, HULLS.carrier, 18, 100, 0.5, 0);
    for (let i = 0; i < 120; i++) keepClear([s], shore, DT);
    const side = (s.len * s.fit * s.hull.beam) / 2;
    expect(s.y + s.offY - side).toBeGreaterThanOrEqual(-0.01);
    expect(s.fit).toBeGreaterThan(0.95);

    const canal = (_x: number, y: number) => y < 0 || y > 2.4;
    const c = launchShip(2, HULLS.carrier, 18, 100, 1.2, 0);
    for (let i = 0; i < 240; i++) keepClear([c], canal, DT);
    expect(c.fit).toBeLessThan(0.6);
    expect((c.len * c.fit * c.hull.beam) / 2).toBeLessThan(1.3);
  });

  /**
   * Follow tiles as the client does: ten a second, a little irregularly, and
   * in a straight line from one to the next.
   */
  function follow(
    s: Ship,
    tiles: readonly (readonly [number, number])[],
    fps: number,
    each: (s: Ship, t: number) => void,
    land: LandAt = sea,
    rest = 0,
  ): void {
    const dt = 1 / fps;
    let t = 0;
    let x = tiles[0][0];
    let y = tiles[0][1];
    for (let i = 1; i < tiles.length + rest * 10; i++) {
      const moving = i < tiles.length;
      const [tx, ty] = tiles[Math.min(i, tiles.length - 1)];
      const until = i * 0.1 + (i % 3 === 0 ? 0.02 : 0);
      const from = [x, y];
      const began = t;
      while (t < until) {
        t += dt;
        const k = Math.min(1, (t - began) / 0.1);
        x = from[0] + (tx - from[0]) * k;
        y = from[1] + (ty - from[1]) * k;
        sail(s, x, y, moving ? 10 : 0, t, dt, land);
        each(s, t);
      }
    }
  }
  /** How often the helm changes sides in earnest. */
  function weave(rates: readonly number[]): number {
    let side = 0;
    let n = 0;
    for (const r of rates) {
      if (Math.abs(r) < 0.06) continue;
      if (side !== 0 && Math.sign(r) !== side) n++;
      side = Math.sign(r);
    }
    return n;
  }
  const stairs = (n: number): [number, number][] =>
    Array.from({ length: n }, (_, i) => [Math.ceil(i / 2), Math.floor(i / 2)]);

  test.each(Object.entries(HULLS))(
    "%s sails a staircase of tiles in a straight line",
    (_, hull) => {
      const s = launchShip(1, hull, 10, 0, 0, Math.PI / 4);
      const rates: number[] = [];
      let astray = 0;
      follow(s, stairs(200), 60, (_, t) => {
        // First it has to get onto that line.
        if (t < 2.5) return;
        rates.push(s.rate);
        astray = Math.max(astray, Math.abs(s.yaw - Math.PI / 4));
      });
      expect(weave(rates)).toBe(0);
      expect(astray).toBeLessThan(0.02);
    },
  );

  test("takes a corner in one turn, without swinging past, and stops dead", () => {
    for (const hull of Object.values(HULLS)) {
      const s = launchShip(1, hull, 11, 0, 0, 0);
      const tiles: [number, number][] = [];
      for (let i = 0; i <= 60; i++) tiles.push([i, 0]);
      for (let i = 1; i <= 60; i++) tiles.push([60, i]);
      const rates: number[] = [];
      let past = 0;
      let jump = 0;
      let last = [0, 0];
      follow(
        s,
        tiles,
        60,
        () => {
          rates.push(s.rate);
          past = Math.max(past, s.yaw - Math.PI / 2);
          jump = Math.max(jump, Math.hypot(s.x - last[0], s.y - last[1]));
          last = [s.x, s.y];
          expect(Math.abs(s.rate)).toBeLessThanOrEqual(hull.turn);
        },
        sea,
        8,
      );
      expect(weave(rates)).toBe(0);
      expect(past).toBeLessThan(0.07);
      expect(jump).toBeLessThan(0.6);
      expect(Math.hypot(s.x - 60, s.y - 60)).toBeLessThan(0.3);
      expect(Math.abs(s.rate)).toBeLessThan(0.01);
      expect(s.speed).toBeLessThan(0.1);
    }
  });

  test("looks the same at any frame rate", () => {
    const at = (fps: number) => {
      const s = launchShip(1, HULLS.warship, 11, 0, 0, 0);
      const tiles: [number, number][] = [];
      for (let i = 0; i <= 40; i++) tiles.push([i, 0]);
      for (let i = 1; i <= 25; i++) tiles.push([40, i]);
      follow(s, tiles, fps, () => {});
      return s;
    };
    const smooth = at(144);
    for (const fps of [25, 40, 60]) {
      const s = at(fps);
      expect(Math.hypot(s.x - smooth.x, s.y - smooth.y)).toBeLessThan(0.7);
      expect(Math.abs(s.yaw - smooth.yaw)).toBeLessThan(0.08);
    }
  });

  test("doesn't cut a headland when it rounds a corner", () => {
    const land = (x: number, y: number) => x < 59.3 && y > 0.7;
    const s = launchShip(1, HULLS.carrier, 18, 0, 0, 0);
    const tiles: [number, number][] = [];
    for (let i = 0; i <= 60; i++) tiles.push([i, 0]);
    for (let i = 1; i <= 60; i++) tiles.push([60, i]);
    let dry = 0;
    follow(
      s,
      tiles,
      60,
      () => {
        if (land(s.x, s.y)) dry++;
      },
      land,
    );
    expect(dry).toBe(0);
  });

  test("turns back without a jump and catches up", () => {
    const s = launchShip(1, HULLS.warship, 11, 0, 0, 0);
    const tiles: [number, number][] = [];
    for (let i = 0; i <= 50; i++) tiles.push([i, 0]);
    for (let i = 49; i >= -90; i--) tiles.push([i, 0]);
    let jump = 0;
    let last = 0;
    follow(s, tiles, 60, () => {
      jump = Math.max(jump, Math.abs(s.x - last));
      last = s.x;
    });
    expect(jump).toBeLessThan(0.7);
    expect(Math.abs(s.x + 90)).toBeLessThan(12);
  });

  test("lies still beside a shore and in a crowd", () => {
    const shore = (_x: number, y: number) => y < 0;
    const ships = [
      launchShip(1, HULLS.carrier, 18, 100, 0.5, 0.3),
      launchShip(2, HULLS.warship, 11, 104, 1, 1.4),
      launchShip(3, HULLS.cargo, 8.5, 98, 2, -0.4),
    ];
    for (let i = 0; i < 300; i++) keepClear(ships, shore, DT);
    const was = ships.map((s) => [s.offX, s.offY, s.fit]);
    let moved = 0;
    for (let i = 0; i < 120; i++) {
      keepClear(ships, shore, DT);
      ships.forEach((s, j) => {
        moved = Math.max(
          moved,
          Math.hypot(s.offX - was[j][0], s.offY - was[j][1]),
          Math.abs(s.fit - was[j][2]),
        );
      });
    }
    expect(moved).toBeLessThan(0.07);
  });

  test("evens out a route's long steps, right by the simulated ship", () => {
    // As real trade routes run: a dozen tiles along, two across.
    const path: [number, number][] = [];
    for (let x = 0, y = 0; x < 260; x++) {
      path.push([x, y]);
      if (x % 12 === 11) path.push([x, ++y], [x, ++y]);
    }
    for (const kind of ["boat", "cargo"] as const) {
      const s = launchShip(
        1,
        HULLS[kind],
        kind === "boat" ? 6.5 : 8.5,
        0,
        0,
        0,
      );
      let turns = 0;
      let sign = 0;
      for (let i = 1; i <= 20 * 60; i++) {
        const n = Math.floor(i / 6);
        const k = i / 6 - n;
        const [ax, ay] = path[n];
        const [bx, by] = path[n + 1];
        const x = ax + (bx - ax) * k;
        const y = ay + (by - ay) * k;
        const points = path.slice(n + 1, n + 1 + ROUTE_AHEAD).flat();
        sail(s, x, y, 10, 0, 1 / 60, undefined, { plan: 1, points });
        if (i < 240) continue;
        expect(Math.abs(s.rate)).toBeLessThan(0.05);
        expect(Math.hypot(s.x - x, s.y - y)).toBeLessThan(4);
        if (Math.abs(s.rate) < 0.04) continue;
        if (sign !== 0 && sign !== Math.sign(s.rate)) turns++;
        sign = Math.sign(s.rate);
      }
      expect(turns).toBeLessThan(5);
    }
  });

  test("is sent another way without a jump", () => {
    const s = launchShip(1, HULLS.cargo, 8.5, 0, 0, 0);
    let was = { x: 0, y: 0, yaw: 0 };
    for (let i = 1; i <= 12 * 60; i++) {
      const d = i / 6;
      const turned = d > 50;
      const at = (q: number): [number, number] =>
        turned && q > 50 ? [50, q - 50] : [q, 0];
      const points: number[] = [];
      for (let q = Math.ceil(d); q < d + ROUTE_AHEAD; q++)
        points.push(...at(q));
      const [x, y] = at(d);
      const route = { plan: turned ? 2 : 1, points };
      sail(s, x, y, 10, 0, 1 / 60, undefined, route);
      expect(Math.hypot(s.x - was.x, s.y - was.y)).toBeLessThan(0.35);
      expect(Math.abs(s.yaw - was.yaw)).toBeLessThan(HULLS.cargo.turn / 55);
      was = { x: s.x, y: s.y, yaw: s.yaw };
    }
    expect(s.yaw).toBeCloseTo(Math.PI / 2, 1);
  });
});
