import { describe, expect, test } from "vitest";
import type { ModelInstance } from "../../../../src/client/render/three/ModelPass";
import type {
  GunSite,
  Pose,
} from "../../../../src/client/render/three/RailGuns";
import {
  angleTo,
  DECK_MOUNT,
  onModel,
  RailGuns,
  tiltAt,
} from "../../../../src/client/render/three/RailGuns";

const ship: Pose = {
  x: 100,
  y: 100,
  h: 0.04,
  scale: 20,
  yaw: 0.8,
  pitch: 0.012,
  roll: 0.025,
};
const paint = () => ({ r: 1, g: 1, b: 1 });

function settle(guns: RailGuns, s: GunSite): ModelInstance[] {
  let list: ModelInstance[] = [];
  for (let i = 0; i < 200; i++) {
    list = [];
    guns.place([s], paint, i * 50, 0.05, list);
  }
  return list;
}

describe("RailGuns", () => {
  test("a naval gun is a child of its carrier", () => {
    const site: GunSite = {
      id: 1,
      ownerID: 7,
      pose: ship,
      naval: true,
      aim: null,
    };
    const list = settle(new RailGuns(), site);
    const turret = list.find((m) => m.model === "railTurret")!;
    const [x, y, h] = onModel(ship, DECK_MOUNT);
    expect(turret.x).toBeCloseTo(x);
    expect(turret.y).toBeCloseTo(y);
    expect(turret.h).toBeCloseTo(h);
    // Clear of the angled runway (its near edge) and the catapults.
    expect(DECK_MOUNT[1] - 0.05).toBeGreaterThan(0.035);
    // And much smaller than the ship.
    expect(turret.scale).toBeLessThan(ship.scale * 0.4);
  });

  test("the turret turns to the target and the slug leaves the muzzle", () => {
    const guns = new RailGuns();
    const aim = [40, 160] as const;
    const site: GunSite = { id: 1, ownerID: 7, pose: ship, naval: true, aim };
    const list = settle(guns, site);
    const turret = list.find((m) => m.model === "railTurret")!;
    const want = Math.atan2(aim[1] - ship.y, aim[0] - ship.x);
    expect(Math.abs(angleTo(turret.yaw!, want))).toBeLessThan(0.01);

    const muzzle = guns.muzzleOf(7)!;
    let fired = 0;
    const at = (charging: boolean, x: number, y: number) =>
      guns.slug(9, 7, charging, x, y, 5, 0, () => fired++);
    expect(at(true, 100, 100)).toBeNull();
    const start = at(false, 100, 100)!;
    start.forEach((v, i) => expect(v).toBeCloseTo(muzzle[i]));
    // Far out it is back on the simulation's line.
    expect(at(false, 60, 140)).toEqual([60, 140, 5]);
    expect(fired).toBe(1);
  });

  test("the turret leans with the deck, whichever way it points", () => {
    const deck = { ...ship, yaw: 0, pitch: 0.1, roll: 0 };
    expect(tiltAt(deck, 0)[0]).toBeCloseTo(0.1);
    expect(tiltAt(deck, Math.PI)[0]).toBeCloseTo(-0.1);
    expect(tiltAt(deck, Math.PI / 2)[0]).toBeCloseTo(0);
  });
});
