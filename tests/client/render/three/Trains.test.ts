import { describe, expect, test } from "vitest";
import { angleTo } from "../../../../src/client/render/three/RailGuns";
import type { Train } from "../../../../src/client/render/three/Trains";
import {
  carAt,
  lay,
  newTrain,
  run,
} from "../../../../src/client/render/three/Trains";

const SIZES = [2.6, 2.2, 2.2, 2.2, 2.2, 2.6];
const LENGTH = SIZES.reduce((a, b) => a + b);

const cars = (t: Train) => {
  let back = 0;
  return SIZES.map((size) => {
    const at = carAt(t, back + size / 2, size);
    back += size;
    return at;
  });
};

/** East, then a right-angle corner south, two tiles a tick. */
const track = (n: number): [number, number] => {
  const d = n * 2;
  return d <= 60 ? [d, 0] : [60, d - 60];
};

/** Run it as the game does; the simulation arrives after `ticks`. */
function ride(
  fps: number,
  ticks: number,
  look: (t: Train, time: number) => void,
) {
  const t = newTrain([track(0)], true);
  let tick = 0;
  for (let i = 1; i < 60 * fps; i++) {
    const time = i / fps;
    while (tick < ticks && tick <= time * 10) lay(t, ...track(++tick));
    if (time * 10 > ticks + 1) t.done = true;
    const left = t.done ? 0 : Math.max(0, tick - time * 10) * 2;
    if (!run(t, 20, left, LENGTH, 1 / fps)) return { t, time };
    look(t, time);
  }
  throw new Error("never arrived");
}

describe("Trains", () => {
  test("pull out of the station from a standstill, one car after another", () => {
    let last = 0;
    const order: number[] = [];
    ride(60, 50, (t, time) => {
      expect(t.speed - last).toBeLessThan(0.2);
      last = t.speed;
      if (time < 0.2) expect(t.at).toBeLessThan(0.5);
      cars(t).forEach((c, i) => {
        if (c.out > 0.05 && !order.includes(i)) order.push(i);
        // What is out is on the track, ahead of the station.
        if (c.out > 0) expect(c.x).toBeGreaterThan(0);
      });
    });
    expect(order).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test("stay coupled and turned along the track, without a jump", () => {
    let was: ReturnType<typeof cars> | null = null;
    ride(60, 50, (t) => {
      const now = cars(t);
      for (let i = 0; i < now.length; i++) {
        const c = now[i];
        if (was !== null) {
          expect(Math.hypot(c.x - was[i].x, c.y - was[i].y)).toBeLessThan(0.6);
          if (was[i].out > 0) {
            expect(Math.abs(angleTo(was[i].yaw, c.yaw))).toBeLessThan(0.42);
          }
        }
        if (i === 0 || c.out < 1 || now[i - 1].out < 1) continue;
        const gap = Math.hypot(c.x - now[i - 1].x, c.y - now[i - 1].y);
        const couple = (SIZES[i] + SIZES[i - 1]) / 2;
        expect(gap).toBeLessThanOrEqual(couple + 1e-6);
        expect(gap).toBeGreaterThan(couple * 0.7);
      }
      was = now;
    });
  });

  test("catch up with the simulation and roll into the last station", () => {
    let behind = Infinity;
    const { t, time } = ride(60, 80, (t, at) => {
      if (at < 8) behind = 160 - (8 - at) * 20 - t.at;
    });
    expect(behind).toBeLessThan(8);
    expect(cars(t).every((c) => c.out === 0)).toBe(true);
    expect(time).toBeLessThan(12);
  });

  test("run the same at any frame rate", () => {
    const at = [30, 60, 144].map((fps) => {
      let seen = 0;
      ride(fps, 80, (t, time) => {
        if (time <= 5 + 1e-6) seen = t.at;
      });
      return seen;
    });
    for (const a of at) expect(Math.abs(a - at[1])).toBeLessThan(0.8);
  });

  test("seen on its way, a train is there at once", () => {
    const t = newTrain([track(3), track(8), track(13)], false);
    run(t, 20, 0, LENGTH, 1 / 60);
    expect(cars(t)[0].out).toBe(1);
    expect(cars(t)[0].x).toBeGreaterThan(20);
  });
});
