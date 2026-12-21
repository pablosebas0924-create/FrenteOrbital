import { describe, expect, test } from "vitest";
import settings from "../../../../src/client/render/gl/render-settings.json";
import {
  BUILDING_MODELS,
  BUILDING_UNIT,
} from "../../../../src/client/render/three/buildings";
import type { Strip } from "../../../../src/client/render/three/Planes";
import {
  comeIn,
  cruiseHeight,
  fly,
  newPlane,
  RUNWAYS,
  takeOff,
} from "../../../../src/client/render/three/Planes";

const DT = 1 / 60;
const set = settings.flight;
const carrier: Strip = {
  pose: { x: 200, y: 200, h: 0.04, scale: 18, yaw: 0.6, pitch: 0, roll: 0 },
  runway: RUNWAYS.carrier,
};

describe("Planes", () => {
  test("cruise clearly above the tallest building and any relief", () => {
    const tallest = Math.max(
      ...Object.values(BUILDING_MODELS).map((m) => m().height * BUILDING_UNIT),
    );
    for (const kind of ["fighter", "cargo"] as const) {
      expect(cruiseHeight(kind, 0, set)).toBeGreaterThan(tallest * 2);
      for (const below of [5, 11, 22]) {
        expect(cruiseHeight(kind, below, set)).toBeGreaterThan(below + tallest);
      }
    }
  });

  test("takes off from the carrier's bow, then banks in its turns", () => {
    const p = newPlane(200, 200, 10, 0);
    takeOff(p, carrier);
    expect(p.phase).toBe("takeoff");
    const deck = p.h;
    let bank = 0;
    for (let i = 0; i < 900; i++) {
      const a = i * DT * 0.45;
      const gx = 200 + 45 * Math.cos(a);
      const gy = 200 + 45 * Math.sin(a);
      fly(p, "fighter", gx, gy, 20, 17, carrier, set, DT);
      if (i === 30) expect(Math.abs(p.h - deck)).toBeLessThan(0.2);
      if (p.phase === "air") bank = Math.max(bank, Math.abs(p.roll));
      expect(Math.abs(p.roll)).toBeLessThanOrEqual(set.maxBank);
    }
    expect(p.phase).toBe("air");
    expect(p.h).toBeGreaterThan(16);
    expect(bank).toBeGreaterThan(0.25);
  });

  test("lands on the moving carrier and stays on its deck", () => {
    const p = newPlane(240, 170, 17, 2);
    const strip: Strip = { ...carrier, pose: { ...carrier.pose } };
    comeIn(p, strip);
    let last = p.h;
    for (let i = 0; i < 480; i++) {
      strip.pose.x += 0.03;
      fly(p, "fighter", 200, 200, 0, 17, strip, set, DT);
      if (p.phase === "approach") {
        expect(p.h).toBeLessThanOrEqual(last + 1e-6);
      }
      last = p.h;
    }
    expect(p.phase).toBe("parked");
    expect(Math.hypot(p.x - strip.pose.x, p.y - strip.pose.y)).toBeLessThan(9);
    expect(p.h).toBeCloseTo(0.04 + RUNWAYS.carrier.z * 18, 1);
  });
});
