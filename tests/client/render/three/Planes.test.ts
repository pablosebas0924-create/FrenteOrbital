import { describe, expect, test } from "vitest";
import settings from "../../../../src/client/render/gl/render-settings.json";
import {
  BUILDING_MODELS,
  BUILDING_UNIT,
} from "../../../../src/client/render/three/buildings";
import type { Plane, Strip } from "../../../../src/client/render/three/Planes";
import {
  comeIn,
  cruiseHeight,
  fly,
  newPlane,
  RUNWAYS,
  takeOff,
} from "../../../../src/client/render/three/Planes";
import { angleTo } from "../../../../src/client/render/three/RailGuns";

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
      fly(p, "fighter", gx, gy, 17, carrier, set, DT);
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
    for (let i = 0; i < 720; i++) {
      strip.pose.x += 0.03;
      fly(p, "fighter", 200, 200, 17, strip, set, DT);
      if (p.phase === "approach") {
        expect(p.h).toBeLessThanOrEqual(last + 1e-6);
      }
      last = p.h;
    }
    expect(p.phase).toBe("parked");
    expect(Math.hypot(p.x - strip.pose.x, p.y - strip.pose.y)).toBeLessThan(9);
    expect(p.h).toBeCloseTo(0.04 + RUNWAYS.carrier.z * 18, 1);
  });

  /** The simulation: a new position every 100 ms, drawn in between. */
  function ticked(at: (tick: number) => [number, number]) {
    return (t: number): [number, number] => {
      const n = Math.floor(t * 10);
      const k = t * 10 - n;
      const [x0, y0] = at(n);
      const [x1, y1] = at(n + 1);
      return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
    };
  }

  function flight(
    p: Plane,
    at: (t: number) => [number, number],
    seconds: number,
    look: (t: number, was: Plane) => void,
    fps = 60,
    strip: Strip | null = null,
  ) {
    for (let i = 1; i <= seconds * fps; i++) {
      const was = { ...p };
      const [x, y] = at(i / fps);
      fly(p, "fighter", x, y, 17, strip, set, 1 / fps);
      look(i / fps, was);
    }
  }

  test("settles on a straight course without swinging across it", () => {
    for (const pace of [2, 3, 5]) {
      const p = newPlane(0, 14, 17, 0.9);
      p.speed = 20;
      let crossed = 0;
      let turns = 0;
      flight(
        p,
        ticked((n) => [n * pace, 0]),
        12,
        (t, was) => {
          if (was.y > 0.3 && p.y < -0.3) crossed++;
          if (t > 1 && was.rate * p.rate < 0 && Math.abs(p.roll) > 0.02)
            turns++;
          if (t > 7) {
            expect(Math.abs(p.roll)).toBeLessThan(0.03);
            expect(Math.abs(p.rate)).toBeLessThan(0.02);
          }
        },
      );
      expect(crossed).toBe(0);
      expect(turns).toBeLessThanOrEqual(1);
      expect(Math.abs(p.y)).toBeLessThan(0.3);
      expect(Math.abs(p.x - 120 * pace)).toBeLessThan(5);
    }
  });

  test("orbits in one steady turn round the patrol's corners", () => {
    const p = newPlane(45, 0, 17, Math.PI / 2);
    p.speed = 20;
    const corner = (i: number): [number, number] => [
      45 * Math.cos((i * Math.PI) / 12),
      45 * Math.sin((i * Math.PI) / 12),
    ];
    // 15 degree legs of about 11.8 tiles, two tiles a tick.
    const at = ticked((n) => {
      const leg = (n * 2) / 11.75;
      const [a, b] = [corner(Math.floor(leg)), corner(Math.floor(leg) + 1)];
      const k = leg % 1;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    });
    const rolls: number[] = [];
    flight(p, at, 20, (t) => {
      if (t < 5) return;
      rolls.push(p.roll);
      expect(p.rate).toBeGreaterThan(0.2);
      expect(Math.hypot(p.x, p.y)).toBeGreaterThan(38);
      expect(Math.hypot(p.x, p.y)).toBeLessThan(52);
    });
    expect(Math.max(...rolls) - Math.min(...rolls)).toBeLessThan(0.15);
  });

  test("a dogfight's hops never jerk it, and its nose leads the way", () => {
    const p = newPlane(0, 0, 17, 0);
    p.speed = 30;
    let seed = 1;
    const spots = Array.from({ length: 400 }, () => {
      seed = (seed * 16807) % 2147483647;
      const a = (seed / 2147483647) * Math.PI * 2;
      return [6 * Math.cos(a), 6 * Math.sin(a)] as [number, number];
    });
    let flips = 0;
    flight(
      p,
      ticked((n) => spots[Math.floor(n / 4)]),
      30,
      (_, was) => {
        const way = Math.atan2(p.y - was.y, p.x - was.x);
        expect(Math.abs(Math.sin(way - p.yaw))).toBeLessThan(0.01);
        expect(Math.cos(way - p.yaw)).toBeGreaterThan(0);
        expect(Math.abs(p.yaw - was.yaw)).toBeLessThan(1.75 / 60);
        expect(Math.abs(p.roll - was.roll)).toBeLessThan(0.08);
        if (was.rate * p.rate < 0) flips++;
        expect(Math.hypot(p.x, p.y)).toBeLessThan(40);
      },
    );
    expect(flips).toBeLessThan(30);
  });

  test("flies the same at any frame rate", () => {
    const ends = [30, 60, 144].map((fps) => {
      const p = newPlane(0, 0, 17, 0);
      p.speed = 20;
      const at = (t: number): [number, number] => [
        45 * Math.sin(t * 0.45),
        45 - 45 * Math.cos(t * 0.45),
      ];
      flight(p, at, 10, () => {}, fps);
      return p;
    });
    for (const p of ends) {
      expect(Math.hypot(p.x - ends[1].x, p.y - ends[1].y)).toBeLessThan(1.2);
      expect(Math.abs(p.roll - ends[1].roll)).toBeLessThan(0.02);
    }
  });

  test("goes from the deck to the air and back without a jump", () => {
    const p = newPlane(200, 200, 10, 0);
    takeOff(p, carrier);
    const at = (t: number): [number, number] =>
      t > 14
        ? [200, 200]
        : [200 + 45 * Math.cos(t / 2), 200 + 45 * Math.sin(t / 2)];
    const phases = new Set<string>();
    flight(
      p,
      at,
      26,
      (t, was) => {
        phases.add(p.phase);
        const step = Math.hypot(p.x - was.x, p.y - was.y) * 60;
        const before = was.speed;
        expect(step).toBeLessThan(Math.max(14, before * 1.35));
        expect(Math.abs(angleTo(was.yaw, p.yaw))).toBeLessThan(0.09);
        expect(Math.abs(p.roll - was.roll)).toBeLessThan(0.05);
        expect(Math.abs(p.pitch - was.pitch)).toBeLessThan(0.05);
        if (t > 14 && p.phase === "air") comeIn(p, carrier);
      },
      60,
      carrier,
    );
    expect([...phases]).toEqual([
      "takeoff",
      "air",
      "approach",
      "rollout",
      "parked",
    ]);
  });

  test("comes round and lands from anywhere, always flying forwards", () => {
    for (const runway of [RUNWAYS.carrier, RUNWAYS.base, RUNWAYS.airport]) {
      const strip: Strip = {
        pose: { ...carrier.pose, scale: runway === RUNWAYS.carrier ? 18 : 9 },
        runway,
      };
      for (let i = 0; i < 40; i++) {
        const a = i * 2.4;
        const r = 3 + i * 3;
        const p = newPlane(
          200 + r * Math.cos(a),
          200 + r * Math.sin(a),
          17,
          i * 1.7,
        );
        p.speed = 20 + (i % 3) * 12;
        comeIn(p, strip);
        flight(
          p,
          () => [200, 200],
          24,
          (_, was) => {
            if (p.phase !== "approach" || was.phase !== "approach") return;
            const v = Math.hypot(p.x - was.x, p.y - was.y) * 60;
            expect(v).toBeGreaterThan(5);
            expect(Math.abs(angleTo(was.yaw, p.yaw))).toBeLessThan(0.06);
            expect(p.h).toBeLessThanOrEqual(was.h + 1e-6);
          },
          60,
          strip,
        );
        expect(p.phase).toBe("parked");
      }
    }
  });

  test("leaves an airport the way it is going", () => {
    const strip: Strip = {
      pose: { ...carrier.pose, scale: 9.5 },
      runway: RUNWAYS.airport,
    };
    for (const way of [0, 1.5, 3, 4.5]) {
      const p = newPlane(200, 200, 17, 0);
      takeOff(p, strip, way);
      let far = 0;
      flight(
        p,
        (t) => [200 + Math.cos(way) * 40 * t, 200 + Math.sin(way) * 40 * t],
        14,
        (t) => {
          const d = Math.hypot(
            p.x - 200 - Math.cos(way) * 40 * t,
            p.y - 200 - Math.sin(way) * 40 * t,
          );
          far = Math.max(far, d);
          if (t > 13.9) expect(d).toBeLessThan(12);
        },
        60,
        strip,
      );
      expect(far).toBeLessThan(170);
    }
  });
});
