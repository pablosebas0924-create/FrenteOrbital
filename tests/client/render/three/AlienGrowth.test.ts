import { describe, expect, test } from "vitest";
import type { Grown } from "../../../../src/client/render/three/AlienGrowth";
import {
  ALIEN_LOOK,
  AlienGrowth,
  joinColony,
} from "../../../../src/client/render/three/AlienGrowth";
import { ALIEN_MODELS } from "../../../../src/client/render/three/aliens";
import type { ModelInstance } from "../../../../src/client/render/three/ModelPass";
import { ALIEN_STRUCTURE_TYPES } from "../../../../src/client/render/types";

const g = (
  id: number,
  x: number,
  y: number,
  level = 1,
  ownerID = 4,
): Grown => ({
  id,
  type: "Alien Nest",
  ownerID,
  x,
  y,
  level,
});
const hill = (x: number, y: number) => 3 + Math.sin(x / 5) + Math.cos(y / 7);
const items = (growth: AlienGrowth): ModelInstance[] => {
  const list: ModelInstance[] = [];
  growth.place(list, () => true, performance.now() + 60_000);
  return list;
};

describe("AlienGrowth", () => {
  test("every alien building has a model of its own", () => {
    const models = [...ALIEN_STRUCTURE_TYPES].map((t) => ALIEN_LOOK[t].model);
    expect(new Set(models).size).toBe(6);
    for (const m of models) expect(ALIEN_MODELS[m]).toBeDefined();
  });

  test("tendons join a colony into one piece, but not its enemies", () => {
    const all = [g(1, 0, 0), g(2, 15, 0), g(3, 30, 5), g(4, 14, 14)];
    expect(joinColony(all)).toHaveLength(3);
    expect(joinColony([...all, g(5, 5, 5, 1, 9)])).toHaveLength(3);
    expect(joinColony([g(1, 0, 0), g(2, 300, 0)])).toHaveLength(0);
  });

  test("tendons and growths lie on the relief, and grow with the level", () => {
    const growth = new AlienGrowth(hill, () => true);
    growth.update([g(1, 50, 50), g(2, 70, 55)], 0);
    const small = items(growth);
    for (const m of small) {
      expect(Math.abs(m.h - hill(m.x, m.y))).toBeLessThan(0.15);
    }
    growth.update([g(1, 50, 50, 5), g(2, 70, 55)], 0);
    expect(items(growth).length).toBeGreaterThan(small.length);
  });
});
