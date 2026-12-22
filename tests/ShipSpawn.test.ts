import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { TransportShipExecution } from "@openfront/engine/execution/TransportShipExecution";
import { WarshipExecution } from "@openfront/engine/execution/WarshipExecution";
import type { Game, Player } from "@openfront/engine/game/Game";
import { isSea, openWater } from "@openfront/engine/game/ShipSpawn";
import { describe, expect, test, vi } from "vitest";
import { setup } from "./util/Setup";

async function world(): Promise<{ game: Game; player: Player }> {
  const info = new PlayerInfo("sailor", PlayerType.Human, null, "sailor");
  const game = await setup(
    "world",
    { infiniteGold: true, instantBuild: true, disableNavMesh: false },
    [info],
  );
  return { game, player: game.player("sailor") };
}

/** Shore tiles spread over the map, on the sea or on an isolated lake. */
function shores(game: Game, sea: boolean, most: number): number[] {
  const found: number[] = [];
  const all = game.width() * game.height();
  for (let i = 0; i < all && found.length < most; i += sea ? 997 : 1) {
    if (!game.isShore(i)) continue;
    const water = game.neighbors(i).filter((n) => game.isWater(n));
    if (water.length === 0) continue;
    if (!water.every((n) => isSea(game, n) === sea)) continue;
    found.push(i);
  }
  return found;
}

describe("ship spawning", () => {
  test("ships leave from open water joined to the sea, never from land", async () => {
    const { game, player } = await world();
    const ports = shores(game, true, 25);
    expect(ports.length).toBeGreaterThan(10);
    let tried = 0;
    for (const tile of ports) {
      player.conquer(tile);
      const port = player.buildUnit(UnitType.Port, tile, {});
      const goal = game.neighbors(tile).find((n) => game.isWater(n))!;
      for (const [type, need] of [
        [UnitType.TradeShip, 1],
        [UnitType.Warship, 1],
        [UnitType.Submarine, 1],
        [UnitType.AircraftCarrier, 2],
      ] as const) {
        const at = player.canBuild(
          type,
          type === UnitType.TradeShip ? tile : goal,
        );
        if (at === false) continue;
        tried++;
        expect(game.isWater(at)).toBe(true);
        expect(isSea(game, at)).toBe(true);
        expect(openWater(game, at, need)).toBe(need);
        expect(game.getWaterComponent(at)).toBe(game.getWaterComponent(goal));
      }
      port.delete(false);
    }
    expect(tried).toBeGreaterThan(40);
  });

  test("no warship or trade ship on an isolated lake, and the player is told", async () => {
    const { game, player } = await world();
    const tile = shores(game, false, 1)[0];
    player.conquer(tile);
    player.buildUnit(UnitType.Port, tile, {});
    const lake = game.neighbors(tile).find((n) => game.isWater(n))!;
    expect(player.canBuild(UnitType.Warship, lake)).toBe(false);
    expect(player.canBuild(UnitType.TradeShip, tile)).toBe(false);
    const [offer] = player.buildableUnits(lake, [UnitType.Warship]);
    expect(offer.noWater).toBe(true);

    const told = vi.spyOn(game, "displayMessage");
    game.addExecution(
      new WarshipExecution({ owner: player, patrolTile: lake }),
    );
    game.executeNextTick();
    expect(player.units(UnitType.Warship)).toHaveLength(0);
    expect(told.mock.calls.map((c) => c[0])).toContain(
      "events_display.no_water_for_ship",
    );
  });

  test("a landing boat starts on the water off the beach", async () => {
    const { game, player } = await world();
    // Boats across a lake are fine too.
    for (const sea of [true, false]) {
      const [home, ...rest] = shores(game, sea, sea ? 40 : 60);
      player.conquer(home);
      player.addTroops(1000);
      const component = game.getWaterComponent(home);
      const beach = rest.find(
        (t) =>
          game.getWaterComponent(t) === component &&
          game.manhattanDist(t, home) > 3,
      );
      if (beach === undefined) continue;
      game.addExecution(new TransportShipExecution(player, beach, 10));
      game.executeNextTick();
      const boats = player.units(UnitType.TransportShip);
      expect(boats).toHaveLength(1);
      expect(game.isWater(boats[0].tile())).toBe(true);
      boats[0].delete(false);
    }
  });
});
