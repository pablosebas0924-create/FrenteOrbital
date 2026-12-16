import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { hiddenUnitIds, trailUnitIds } from "../../src/client/FrenteVision";
import { frenteFx } from "../../src/client/render/FrenteFx";
import type { GameView } from "../../src/client/view";

const W = 200;
/** Deep night with the default cycle (8 min day, 4 min night). */
const NIGHT_TICK = 6000;

interface FakeUnit {
  id(): number;
  type(): UnitType;
  tile(): number;
  isActive(): boolean;
  owner(): FakePlayer;
}
interface FakePlayer {
  smallID(): number;
  isAlive(): boolean;
  isFriendly(p: FakePlayer): boolean;
}

function player(smallID: number, alive = true): FakePlayer {
  return {
    smallID: () => smallID,
    isAlive: () => alive,
    isFriendly: () => false,
  };
}

function unit(
  id: number,
  type: UnitType,
  owner: FakePlayer,
  x: number,
  y: number,
  active = true,
): FakeUnit {
  return {
    id: () => id,
    type: () => type,
    tile: () => y * W + x,
    isActive: () => active,
    owner: () => owner,
  };
}

/** A map where `me` owns the column x < 10 and nothing else. */
function fakeGame(me: FakePlayer | null, units: FakeUnit[]): GameView {
  const game = {
    myPlayer: () => me,
    units: (...types: UnitType[]) =>
      units.filter((u) => u.isActive() && types.includes(u.type())),
    unitsOwnedBy: (id: number) =>
      units.filter((u) => u.owner().smallID() === id),
    config: () => ({ gameConfig: () => ({}) }),
    ticksSinceStart: () => NIGHT_TICK,
    x: (t: number) => t % W,
    y: (t: number) => Math.floor(t / W),
    ref: (x: number, y: number) => y * W + x,
    isValidCoord: (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < W,
    ownerID: (t: number) => (me !== null && t % W < 10 ? me.smallID() : 0),
  };
  return game as unknown as GameView;
}

describe("Frente Orbital fog of war", () => {
  test("at night, enemy ships far from you are hidden", () => {
    const me = player(1);
    const enemy = player(2);
    const far = unit(10, UnitType.TransportShip, enemy, 150, 100);
    const near = unit(11, UnitType.TransportShip, enemy, 12, 100);
    const hidden = hiddenUnitIds(fakeGame(me, [far, near]));
    expect(hidden.has(10)).toBe(true);
    expect(hidden.has(11)).toBe(false);
  });

  test("at night, warships and carriers stay visible, yours and theirs", () => {
    const me = player(1);
    const enemy = player(2);
    const theirWarship = unit(10, UnitType.Warship, enemy, 150, 100);
    const theirCarrier = unit(11, UnitType.AircraftCarrier, enemy, 160, 100);
    const myWarship = unit(12, UnitType.Warship, me, 190, 190);
    const hidden = hiddenUnitIds(
      fakeGame(me, [theirWarship, theirCarrier, myWarship]),
    );
    expect(hidden.size).toBe(0);
  });

  test("at night, your own units see enemy ships close to them", () => {
    const me = player(1);
    const enemy = player(2);
    // Deep night: you see 13 tiles around your units.
    const mine = unit(1, UnitType.Warship, me, 160, 100);
    const close = unit(10, UnitType.TradeShip, enemy, 150, 100);
    const diagonal = unit(11, UnitType.TradeShip, enemy, 169, 109);
    const far = unit(12, UnitType.TradeShip, enemy, 180, 100);
    const hidden = hiddenUnitIds(fakeGame(me, [mine, close, diagonal, far]));
    expect(hidden.has(10)).toBe(false);
    expect(hidden.has(11)).toBe(false);
    expect(hidden.has(12)).toBe(true);
    expect(hidden.has(1)).toBe(false);
  });

  test("a defeated player watching the game sees every ship, like a spectator", () => {
    const me = player(1, false);
    const enemy = player(2);
    const ship = unit(10, UnitType.Warship, enemy, 150, 100);
    const sub = unit(12, UnitType.Submarine, enemy, 160, 100);
    expect(hiddenUnitIds(fakeGame(me, [ship, sub])).size).toBe(0);
  });

  test("ships the fog hides leave no wake to give them away", () => {
    const enemy = player(2);
    const units = [
      unit(10, UnitType.TransportShip, enemy, 150, 100),
      unit(11, UnitType.TransportShip, enemy, 12, 100),
      unit(12, UnitType.TransportShip, enemy, 13, 100, false),
      unit(13, UnitType.Warship, enemy, 14, 100),
    ];
    const out: number[] = [];
    trailUnitIds(units as never, new Set([10]), out);
    expect(out).toEqual([11]);
  });

  test("nobody sees what happens inside a hurricane but the owner", () => {
    const me = player(1);
    const enemy = player(2);
    const inStorm = unit(10, UnitType.Warship, enemy, 100, 100);
    const mine = unit(11, UnitType.Warship, me, 102, 100);
    const outside = unit(12, UnitType.Warship, enemy, 5, 100);
    frenteFx.hurricanes = [{ id: 1, x: 100, y: 100, radius: 10, strength: 60 }];
    try {
      // Even a spectator can't see through the clouds.
      for (const viewer of [me, null]) {
        const hidden = hiddenUnitIds(
          fakeGame(viewer, [inStorm, mine, outside]),
        );
        expect(hidden.has(10)).toBe(true);
        expect(hidden.has(12)).toBe(false);
      }
      expect(hiddenUnitIds(fakeGame(me, [mine])).has(11)).toBe(false);
    } finally {
      frenteFx.hurricanes = [];
    }
  });
});
