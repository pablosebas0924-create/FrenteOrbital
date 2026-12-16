import {
  FRENTE_MAPS,
  planetOf,
  TESTING_MAPS,
} from "@openfront/engine-api/game/FrenteMaps";
import {
  GameMapType,
  listedMaps,
  maps,
} from "@openfront/engine-api/game/GameTypes";
import { describe, expect, test } from "vitest";

describe("listedMaps", () => {
  test("leaves out the hidden tutorial map", () => {
    expect(maps.find((m) => m.type === GameMapType.Tutorial)?.hidden).toBe(
      true,
    );
    expect(listedMaps.some((m) => m.type === GameMapType.Tutorial)).toBe(false);
  });

  test("offers only the Frente Orbital maps, in their order", () => {
    expect(listedMaps.map((m) => m.type)).toEqual(FRENTE_MAPS);
    expect(listedMaps.every((m) => m.hidden !== true)).toBe(true);
  });

  test("the Moon and Mars maps have their own planet; the rest are Earth", () => {
    expect(planetOf(GameMapType.LunaFrente)).toBe("moon");
    expect(planetOf(GameMapType.MarteFrente)).toBe("mars");
    expect(planetOf(GameMapType.World4000)).toBe("earth");
    expect(TESTING_MAPS.has(GameMapType.LunaFrente)).toBe(true);
    expect(TESTING_MAPS.has(GameMapType.World)).toBe(false);
  });
});
