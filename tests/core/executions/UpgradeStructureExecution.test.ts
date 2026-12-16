import type { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  GameType,
  MAX_UPGRADE_AMOUNT,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { ConstructionExecution } from "@openfront/engine/execution/ConstructionExecution";
import { UpgradeStructureExecution } from "@openfront/engine/execution/UpgradeStructureExecution";
import { describe, expect, it } from "vitest";
import { setup } from "../../util/Setup";

describe("UpgradeStructureExecution", () => {
  it("upgrades a structure the specified amount of times", async () => {
    const game = await setup(
      "ocean_and_land",
      { gameType: GameType.Singleplayer, instantBuild: true },
      [],
      undefined,
      undefined,
      false,
    );
    const playerInfo = new PlayerInfo(
      "player1",
      PlayerType.Human,
      null,
      "player1_id",
    );
    game.addPlayer(playerInfo);
    const player = game.player("player1_id")!;

    let landTile: TileRef | undefined = undefined;
    for (let y = 0; y < game.map().height(); y++) {
      for (let x = 0; x < game.map().width(); x++) {
        const t = game.ref(x, y);
        if (game.isLand(t)) {
          landTile = t;
          break;
        }
      }
      if (landTile !== undefined) break;
    }

    player.conquer(landTile!);
    const city = player.buildUnit(UnitType.City, landTile!, {});

    game.endSpawnPhase();

    player.addGold(10_000_000n);

    expect(city.level()).toBe(1);

    const execution = new UpgradeStructureExecution(player, city.id(), 5);
    game.addExecution(execution);
    game.executeNextTick();

    expect(city.level()).toBe(6);
  });

  it("stops upgrading early if player cannot afford remaining amounts", async () => {
    const game = await setup(
      "ocean_and_land",
      { gameType: GameType.Singleplayer, instantBuild: true },
      [],
      undefined,
      undefined,
      false,
    );
    const playerInfo = new PlayerInfo(
      "player1",
      PlayerType.Human,
      null,
      "player1_id",
    );
    game.addPlayer(playerInfo);
    const player = game.player("player1_id")!;

    let landTile: TileRef | undefined = undefined;
    for (let y = 0; y < game.map().height(); y++) {
      for (let x = 0; x < game.map().width(); x++) {
        const t = game.ref(x, y);
        if (game.isLand(t)) {
          landTile = t;
          break;
        }
      }
      if (landTile !== undefined) break;
    }

    player.conquer(landTile!);
    const city = player.buildUnit(UnitType.City, landTile!, {});

    game.endSpawnPhase();

    player.addGold(750_000n);

    expect(city.level()).toBe(1);

    const execution = new UpgradeStructureExecution(player, city.id(), 5);
    game.addExecution(execution);
    game.executeNextTick();

    expect(city.level()).toBe(3);
  });

  it("advertised bulk upgrade totals match what is actually charged", async () => {
    const game = await setup(
      "ocean_and_land",
      { gameType: GameType.Singleplayer, instantBuild: true },
      [],
      undefined,
      undefined,
      false,
    );
    const playerInfo = new PlayerInfo(
      "player1",
      PlayerType.Human,
      null,
      "player1_id",
    );
    game.addPlayer(playerInfo);
    const player = game.player("player1_id")!;

    let landTile: TileRef | undefined = undefined;
    for (let y = 0; y < game.map().height(); y++) {
      for (let x = 0; x < game.map().width(); x++) {
        const t = game.ref(x, y);
        if (game.isLand(t)) {
          landTile = t;
          break;
        }
      }
      if (landTile !== undefined) break;
    }

    player.conquer(landTile!);
    const city = player.buildUnit(UnitType.City, landTile!, {});

    game.endSpawnPhase();

    player.addGold(10_000_000n);

    const bu = player
      .buildableUnits(landTile!)
      .find((b) => b.type === UnitType.City)!;
    expect(bu.canUpgrade).toBe(city.id());
    expect(bu.upgradeCosts).toHaveLength(MAX_UPGRADE_AMOUNT);
    // First step is the currently-displayed single cost; city costs escalate
    // per level, so the x5 total must exceed a naive cost * 5.
    expect(bu.upgradeCosts![0]).toBe(bu.cost);
    expect(bu.upgradeCosts![4]).toBeGreaterThan(bu.cost * 5n);

    const goldBefore = player.gold();
    game.addExecution(new UpgradeStructureExecution(player, city.id(), 5));
    game.executeNextTick();

    expect(city.level()).toBe(6);
    expect(goldBefore - player.gold()).toBe(bu.upgradeCosts![4]);
  });

  test("ConstructionExecution directly builds a new structure at x5 and x15", async () => {
    const game = await setup(
      "plains",
      { instantBuild: true, infiniteGold: false, infiniteTroops: false },
      [new PlayerInfo("p1", PlayerType.Human, null, "p1")],
    );
    const player = game.player("p1");

    const landTiles: TileRef[] = [];
    for (let x = 0; x < game.width() && landTiles.length < 2; x++) {
      for (let y = 0; y < game.height() && landTiles.length < 2; y++) {
        const ref = game.ref(x, y);
        if (game.isLand(ref) && !game.hasOwner(ref)) {
          const farEnough = landTiles.every(
            (t) => game.manhattanDist(t, ref) > 40,
          );
          if (farEnough) {
            player.conquer(ref);
            landTiles.push(ref);
          }
        }
      }
    }
    expect(landTiles).toHaveLength(2);

    game.endSpawnPhase();
    player.addGold(500_000_000n);

    // Direct x5 build on empty land: upgradeCosts is populated and matches exact spend.
    const bu5 = player
      .buildableUnits(landTiles[0])
      .find((b) => b.type === UnitType.City)!;
    expect(bu5.canBuild).not.toBe(false);
    expect(bu5.canUpgrade).toBe(false);
    expect(bu5.upgradeCosts).toHaveLength(MAX_UPGRADE_AMOUNT);

    const goldBefore5 = player.gold();
    game.addExecution(
      new ConstructionExecution(
        player,
        UnitType.City,
        landTiles[0],
        undefined,
        5,
      ),
    );
    game.executeNextTick();
    game.executeNextTick();

    const city5 = player
      .units(UnitType.City)
      .find((u) => u.tile() === landTiles[0])!;
    expect(city5).toBeDefined();
    expect(city5.level()).toBe(5);
    expect(goldBefore5 - player.gold()).toBe(bu5.upgradeCosts![4]);

    // Direct x15 build (and capping above 15 at maxStructureLevel = 15).
    const bu15 = player
      .buildableUnits(landTiles[1])
      .find((b) => b.type === UnitType.City)!;
    const goldBefore15 = player.gold();
    game.addExecution(
      new ConstructionExecution(
        player,
        UnitType.City,
        landTiles[1],
        undefined,
        20,
      ),
    );
    game.executeNextTick();
    game.executeNextTick();

    const city15 = player
      .units(UnitType.City)
      .find((u) => u.tile() === landTiles[1])!;
    expect(city15).toBeDefined();
    expect(city15.level()).toBe(15);
    expect(goldBefore15 - player.gold()).toBe(bu15.upgradeCosts![14]);
  });

  test("direct x5 build buys only the levels the treasury covers, never going negative", async () => {
    const game = await setup(
      "plains",
      { instantBuild: true, infiniteGold: false, infiniteTroops: false },
      [new PlayerInfo("p1", PlayerType.Human, null, "p1")],
    );
    const player = game.player("p1");
    let tile: TileRef | null = null;
    for (let x = 0; x < game.width() && tile === null; x++) {
      for (let y = 0; y < game.height() && tile === null; y++) {
        const ref = game.ref(x, y);
        if (game.isLand(ref) && !game.hasOwner(ref)) tile = ref;
      }
    }
    player.conquer(tile!);
    game.endSpawnPhase();
    player.addGold(500_000_000n);
    const bu = player
      .buildableUnits(tile!)
      .find((b) => b.type === UnitType.City)!;
    // Exactly enough for three levels.
    player.removeGold(player.gold());
    player.addGold(bu.upgradeCosts![2]);
    game.addExecution(
      new ConstructionExecution(player, UnitType.City, tile!, undefined, 5),
    );
    game.executeNextTick();
    game.executeNextTick();
    const city = player.units(UnitType.City).find((u) => u.tile() === tile)!;
    expect(city.level()).toBe(3);
    expect(player.gold()).toBe(0n);
  });

  test("direct x5 build with a construction time finishes at level 5", async () => {
    const game = await setup(
      "plains",
      { instantBuild: false, infiniteGold: false, infiniteTroops: false },
      [new PlayerInfo("p1", PlayerType.Human, null, "p1")],
    );
    const player = game.player("p1");
    let tile: TileRef | null = null;
    for (let x = 0; x < game.width() && tile === null; x++) {
      for (let y = 0; y < game.height() && tile === null; y++) {
        const ref = game.ref(x, y);
        if (game.isLand(ref) && !game.hasOwner(ref)) tile = ref;
      }
    }
    player.conquer(tile!);
    game.endSpawnPhase();
    player.addGold(500_000_000n);
    game.addExecution(
      new ConstructionExecution(player, UnitType.City, tile!, undefined, 5),
    );
    game.executeNextTick();
    game.executeNextTick();
    const city = player.units(UnitType.City).find((u) => u.tile() === tile)!;
    expect(city.level()).toBe(5);
    expect(city.isUnderConstruction()).toBe(true);
    // No stacking upgrades on top while it is still being built.
    expect(player.canUpgradeUnit(city)).toBe(false);
    const duration = game
      .config()
      .unitInfo(UnitType.City).constructionDuration!;
    for (let i = 0; i < duration + 2; i++) game.executeNextTick();
    expect(city.isUnderConstruction()).toBe(false);
    expect(city.level()).toBe(5);
  });
});
