import {
  CHANCE_SCALE,
  pulseShieldChances,
  pulseShieldCost,
  pulseShieldRange,
} from "@openfront/engine-lib/configuration/PulseShieldRules";
import { describe, expect, test } from "vitest";

const LEVELS = Array.from({ length: 15 }, (_, i) => i + 1);

describe("PulseShieldRules", () => {
  test("cost(n) = 2M x 1.8^(n-1)", () => {
    expect(LEVELS.slice(0, 4).map(pulseShieldCost)).toEqual([
      2_000_000n,
      3_600_000n,
      6_480_000n,
      11_664_000n,
    ]);
    for (const n of LEVELS) {
      const want = 2_000_000 * 1.8 ** (n - 1);
      expect(Math.abs(Number(pulseShieldCost(n)) - want)).toBeLessThan(2);
    }
  });

  test("range(n) = 35 x (1 + 0.15 x (n-1)), in whole tiles", () => {
    for (const n of LEVELS) {
      const want = 35 * (1 + 0.15 * (n - 1));
      expect(Math.abs(pulseShieldRange(n) - want)).toBeLessThanOrEqual(0.5001);
      expect(Number.isInteger(pulseShieldRange(n))).toBe(true);
    }
  });

  test("chance(n) = 0.95 - 0.25 x 0.8^(n-1), never reaching 95 %", () => {
    let last = 0;
    for (const n of LEVELS) {
      const { deflect, stop, fail } = pulseShieldChances(n);
      expect(deflect + stop + fail).toBe(CHANCE_SCALE);
      const hit = (deflect + stop) / CHANCE_SCALE;
      expect(hit).toBeCloseTo(0.95 - 0.25 * 0.8 ** (n - 1), 3);
      expect(hit).toBeGreaterThan(last);
      expect(hit).toBeLessThan(0.95);
      last = hit;
    }
    expect(pulseShieldChances(1)).toEqual({
      deflect: 5000,
      stop: 2000,
      fail: 3000,
    });
  });
});
