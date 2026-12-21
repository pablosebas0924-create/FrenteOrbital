import {
  AlienStructures,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import {
  ALIEN_STRUCTURES,
  ALIENS,
  alienStructureCost,
  alienStructureHealth,
} from "@openfront/engine-lib/configuration/AlienRules";
import { beforeEach, describe, expect, test } from "vitest";
import { AlienInvasionExecution } from "../packages/engine/src/execution/AlienInvasionExecution";
import { PlayerExecution } from "../packages/engine/src/execution/PlayerExecution";
import type { Game, Player } from "../packages/engine/src/game/Game";
import { setup } from "./util/Setup";
import { expectSnapshotRoundTrip } from "./util/Snapshot";
import { executeTicks } from "./util/utils";

const COLONY = AlienStructures.types;

describe("alien colonies", () => {
  let game: Game;
  let human: Player;
  let alien: Player;

  const claim = (p: Player, x0: number, y0: number, size: number) => {
    for (let y = y0; y < y0 + size; y++) {
      for (let x = x0; x < x0 + size; x++) {
        if (!game.isValidCoord(x, y)) continue;
        const t = game.ref(x, y);
        if (game.isLand(t)) p.conquer(t);
      }
    }
  };
  /** Units have ids as they come: the first nest is where a pod landed. */
  const nest = () => alien.units(UnitType.AlienNest)[0];

  beforeEach(async () => {
    game = await setup("big_plains", { instantBuild: true }, [
      new PlayerInfo("human", PlayerType.Human, null, "human"),
    ]);
    human = game.player("human");
    claim(human, 0, 0, 12);
    game.addExecution(new PlayerExecution(human));
    game.addExecution(new AlienInvasionExecution(true, 77));
    executeTicks(game, 4);
    alien = game.players().find((p) => p.isAlien())!;
    // Room to grow in.
    const at = nest().tile();
    claim(alien, game.x(at) - 40, game.y(at) - 40, 80);
    claim(human, 0, 0, 12);
  });

  test("every pod grows a nest, and the nest a colony with all it needs", () => {
    expect(alien.units(UnitType.AlienNest).length).toBeGreaterThan(0);
    alien.addGold(100_000_000n);
    executeTicks(game, 1500);
    for (const type of COLONY) {
      if (type === UnitType.AlienBeacon) continue;
      expect(alien.units(type).length, type).toBeGreaterThan(0);
    }
    // Spaced out, on their own ground, and grown in level.
    const all = alien.units(COLONY);
    for (const a of all) {
      expect(game.owner(a.tile())).toBe(alien);
      for (const b of all) {
        if (a === b) continue;
        expect(
          game.euclideanDistSquared(a.tile(), b.tile()),
        ).toBeGreaterThanOrEqual(ALIENS.spacing ** 2 - 1);
      }
    }
    expect(nest().level()).toBeGreaterThan(1);
  });

  test("they pay for what they build", () => {
    alien.setGold(0n);
    executeTicks(game, 9);
    const before = alien.units(COLONY).length;
    alien.setGold(0n);
    executeTicks(game, ALIENS.buildTicks);
    // Income alone doesn't buy anything this soon.
    expect(alien.units(COLONY)).toHaveLength(before);
    alien.setGold(alienStructureCost(UnitType.AlienExtractor, 1));
    executeTicks(game, ALIENS.buildTicks);
    expect(alien.units(UnitType.AlienExtractor).length).toBeGreaterThan(0);
  });

  test("a tower shoots down what comes near", () => {
    const at = nest().tile();
    const spot = game.ref(game.x(at) + 12, game.y(at));
    alien.buildUnit(UnitType.AlienTower, spot, {}, true);
    const plane = human.buildUnit(
      UnitType.Fighter,
      game.ref(game.x(at) + 20, game.y(at)),
      {},
      true,
    );
    const health = plane.health();
    executeTicks(game, ALIENS.towerCooldown * 2 + 2);
    expect(plane.health()).toBeLessThan(health);
    executeTicks(game, 200);
    expect(plane.isActive()).toBe(false);
  });

  test("health grows with the level, and a generator takes most of a hit", () => {
    const n = nest();
    const full = alienStructureHealth(UnitType.AlienNest, 1);
    expect(n.maxHealth()).toBe(full);
    n.modifyHealth(-1000, human);
    expect(n.health()).toBe(full - 1000);

    const at = n.tile();
    const near = game.ref(game.x(at) + 10, game.y(at));
    alien.buildUnit(UnitType.AlienShieldGenerator, near, {}, true);
    n.modifyHealth(-1000, human);
    expect(n.health()).toBe(full - 1000 - 10 * ALIENS.shieldLetsThrough);

    n.increaseLevel();
    expect(n.maxHealth()).toBeGreaterThan(full);
  });

  test("destroying one pays, and taking the ground destroys it", () => {
    const at = nest().tile();
    const spot = game.ref(game.x(at) + 12, game.y(at) + 3);
    const mine = alien.buildUnit(UnitType.AlienExtractor, spot, {}, true);
    const gold = human.gold();
    mine.modifyHealth(-1_000_000, human);
    expect(mine.isActive()).toBe(false);
    expect(human.gold() - gold).toBe(BigInt(ALIENS.bounty));

    const heart = nest();
    human.conquer(heart.tile());
    executeTicks(game, 2);
    expect(heart.isActive()).toBe(false);
    // Never captured: nobody else can use them.
    expect(human.units(COLONY)).toHaveLength(0);
  });

  test("incubators hatch saucers and troops", () => {
    for (const s of alien.units(UnitType.AlienShip)) s.delete(false);
    const at = nest().tile();
    alien.buildUnit(
      UnitType.AlienIncubator,
      game.ref(game.x(at) - 12, game.y(at)),
      {},
      true,
    );
    executeTicks(game, ALIENS.hatchTicks + 5);
    expect(alien.units(UnitType.AlienShip).length).toBeGreaterThan(0);
  });

  test("a beacon founds a new nest far away, then burns out", () => {
    const nests = alien.units(UnitType.AlienNest).length;
    const at = nest().tile();
    const beacon = alien.buildUnit(
      UnitType.AlienBeacon,
      game.ref(game.x(at), game.y(at) + 12),
      {},
      true,
    );
    // Held at one nest's worth of growth, so nothing else calls.
    for (let i = 0; i < ALIENS.beaconTicks + 30; i += 30) {
      alien.setGold(0n);
      executeTicks(game, 30);
    }
    expect(beacon.isActive()).toBe(false);
    const now = alien.units(UnitType.AlienNest);
    expect(now.length).toBe(nests + 1);
    for (const a of now) {
      for (const b of now) {
        if (a === b) continue;
        expect(
          game.euclideanDistSquared(a.tile(), b.tile()),
        ).toBeGreaterThanOrEqual(1);
      }
    }
  });

  test("a colony survives a snapshot and goes on the same", async () => {
    alien.addGold(6_000_000n);
    executeTicks(game, 700);
    expect(alien.units(COLONY).length).toBeGreaterThan(3);
    await expectSnapshotRoundTrip(game, "big_plains", 130);
  });

  test("costs and health are sound for every type and level", () => {
    for (const type of COLONY) {
      const { maxLevel, cost, health } = ALIEN_STRUCTURES[type];
      expect(alienStructureCost(type, 1)).toBe(BigInt(cost));
      expect(alienStructureHealth(type, 1)).toBe(health);
      for (let l = 2; l <= maxLevel; l++) {
        expect(alienStructureCost(type, l)).toBeGreaterThan(
          alienStructureCost(type, l - 1),
        );
        expect(alienStructureHealth(type, l)).toBeGreaterThan(
          alienStructureHealth(type, l - 1),
        );
      }
    }
  });
});
