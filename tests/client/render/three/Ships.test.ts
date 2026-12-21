import { describe, expect, test } from "vitest";
import type { Ship } from "../../../../src/client/render/three/Ships";
import {
  berth,
  hullGap,
  HULLS,
  keepClear,
  launchShip,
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
});
