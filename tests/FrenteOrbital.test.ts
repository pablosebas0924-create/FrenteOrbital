import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { AttackExecution } from "@openfront/engine/execution/AttackExecution";
import { SatelliteExecution } from "@openfront/engine/execution/SatelliteExecution";
import { WarshipExecution } from "@openfront/engine/execution/WarshipExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { constructionExecution, executeTicks } from "./util/utils";

// Frente Orbital: aviones comerciales, base militar, cazas, portaaviones,
// satélites y cañón de rieles.

let game: Game;
let attacker: Player;
let defender: Player;

function claimSquare(p: Player, x0: number, y0: number, size: number) {
  for (let y = y0; y < y0 + size; y++) {
    for (let x = x0; x < x0 + size; x++) {
      const t = game.ref(x, y);
      if (game.isLand(t) && !game.hasOwner(t)) p.conquer(t);
    }
  }
}

async function landGame() {
  game = await setup("big_plains", { instantBuild: true }, [
    new PlayerInfo("attacker", PlayerType.Human, null, "attacker"),
    new PlayerInfo("defender", PlayerType.Human, null, "defender"),
  ]);
  attacker = game.player("attacker");
  defender = game.player("defender");
  claimSquare(attacker, 0, 0, 40);
  claimSquare(defender, 150, 150, 50);
  attacker.addGold(500_000_000n);
  defender.addGold(500_000_000n);
  defender.addTroops(100_000);
}

describe("Frente Orbital — air and space", () => {
  beforeEach(landGame);

  test("airports send cargo planes that pay both sides on landing", () => {
    constructionExecution(game, attacker, 10, 10, UnitType.Airport);
    constructionExecution(game, defender, 170, 170, UnitType.Airport);
    const a = attacker.gold();
    const d = defender.gold();
    executeTicks(game, game.config().cargoPlaneInterval() + 2);
    expect(game.units(UnitType.CargoPlane).length).toBeGreaterThan(0);
    executeTicks(game, 120);
    expect(attacker.gold()).toBeGreaterThan(a);
    expect(defender.gold()).toBeGreaterThan(d);
  });

  test("fighters need a military base, defend it and repair there", () => {
    constructionExecution(game, attacker, 20, 20, UnitType.Fighter);
    expect(attacker.units(UnitType.Fighter)).toHaveLength(0);

    constructionExecution(game, attacker, 20, 20, UnitType.MilitaryBase);
    const base = attacker.units(UnitType.MilitaryBase)[0];
    constructionExecution(game, attacker, 20, 20, UnitType.Fighter);
    const fighters = attacker.units(UnitType.Fighter);
    expect(fighters).toHaveLength(1);
    const fighter = fighters[0];
    expect(fighter.targetUnit()).toBe(base);

    // An enemy cargo plane flying past gets shot down.
    constructionExecution(game, attacker, 5, 35, UnitType.Airport);
    constructionExecution(game, defender, 170, 170, UnitType.Airport);
    executeTicks(game, game.config().cargoPlaneInterval() + 2);
    const plane = defender.units(UnitType.CargoPlane)[0];
    expect(plane).toBeDefined();
    plane.move(game.ref(40, 40));
    executeTicks(game, 60);
    expect(plane.isActive()).toBe(false);

    // Damaged: it flies home and repairs.
    fighter.modifyHealth(-1200);
    executeTicks(game, 200);
    const max = game.config().unitInfo(UnitType.Fighter).maxHealth!;
    expect(fighter.health()).toBe(max);

    // Without a home it crashes.
    base.delete(false);
    executeTicks(game, 3);
    expect(fighter.isActive()).toBe(false);
  });

  test("satellites need a space port, orbit, pay gold and are capped", () => {
    game.addExecution(new SatelliteExecution(attacker, game.ref(5, 5)));
    executeTicks(game, 2);
    expect(attacker.units(UnitType.Satellite)).toHaveLength(0);

    constructionExecution(game, attacker, 8, 8, UnitType.SpacePort);
    const max = game.config().maxSatellitesPerPlayer();
    for (let i = 0; i < max + 1; i++) {
      game.addExecution(new SatelliteExecution(attacker, game.ref(5, 5)));
      executeTicks(game, 2);
    }
    expect(attacker.units(UnitType.Satellite)).toHaveLength(max);

    // First the rocket climbs from the pad...
    const sat = attacker.units(UnitType.Satellite)[0];
    expect(sat.targetTile()).toBeDefined();
    const pad = sat.tile();
    executeTicks(game, 40);
    // ...then it is in orbit, moving along its ground track and paying gold.
    expect(sat.targetTile()).toBeUndefined();
    expect(sat.tile()).not.toBe(pad);
    const start = sat.tile();
    const goldBefore = attacker.gold();
    executeTicks(game, 20);
    expect(sat.tile()).not.toBe(start);
    expect(attacker.gold()).toBeGreaterThan(goldBefore);
  });

  test("the railgun: one per player, fires with EM ammo, then reloads", () => {
    constructionExecution(game, attacker, 10, 10, UnitType.RailgunShot);
    expect(game.units(UnitType.RailgunShot)).toHaveLength(0);

    constructionExecution(game, attacker, 10, 10, UnitType.Railgun);
    constructionExecution(game, attacker, 30, 30, UnitType.Railgun);
    expect(attacker.units(UnitType.Railgun)).toHaveLength(1);
    const gun = attacker.units(UnitType.Railgun)[0];

    // Can't shoot your own land.
    constructionExecution(game, attacker, 20, 20, UnitType.RailgunShot);
    expect(gun.isInCooldown()).toBe(false);

    constructionExecution(game, defender, 175, 175, UnitType.City);
    const target = game.ref(175, 175);
    const troopsBefore = defender.troops();
    constructionExecution(game, attacker, 175, 175, UnitType.RailgunShot);
    expect(gun.isInCooldown()).toBe(true);
    executeTicks(game, 10);
    expect(game.units(UnitType.RailgunShot)).toHaveLength(0);
    expect(game.owner(target).isPlayer()).toBe(false);
    expect(game.hasFallout(target)).toBe(true);
    expect(defender.units(UnitType.City)).toHaveLength(0);
    expect(defender.troops()).toBeLessThan(troopsBefore);
    expect(game.units(UnitType.EMField)).toHaveLength(1);

    // Blast radius is 75 % of a hydrogen bomb's area.
    const { outer } = game.config().railgunMagnitude();
    // (Hydrogen bomb: outer radius 100 in the real config.)
    expect((outer * outer) / (100 * 100)).toBeCloseTo(0.75, 1);

    // No second shot until it reloads.
    constructionExecution(game, attacker, 160, 160, UnitType.RailgunShot);
    expect(game.units(UnitType.EMField)).toHaveLength(1);
    executeTicks(game, game.config().railgunCooldown());
    expect(gun.isInCooldown()).toBe(false);
  });

  test("the EM zone can't be conquered for 15 minutes, then it can", () => {
    constructionExecution(game, attacker, 10, 10, UnitType.Railgun);
    // Hit the corner of the defender's land so part of it survives.
    constructionExecution(game, attacker, 120, 120, UnitType.RailgunShot);
    executeTicks(game, 10);
    expect(game.hasFallout(game.ref(120, 120))).toBe(true);

    // Scorched tiles touching what the defender still holds.
    const edge: number[] = [];
    for (const t of defender.borderTiles()) {
      for (const n of game.neighbors(t)) {
        if (game.hasFallout(n) && !game.hasOwner(n)) edge.push(n);
      }
    }
    expect(edge.length).toBeGreaterThan(0);

    defender.addTroops(500_000);
    game.addExecution(new AttackExecution(200_000, defender, null));
    executeTicks(game, 200);
    expect(edge.every((t) => !game.hasOwner(t))).toBe(true);

    executeTicks(game, game.config().emFieldLockTicks());
    expect(game.units(UnitType.EMField)).toHaveLength(0);
    defender.addTroops(500_000);
    game.addExecution(new AttackExecution(400_000, defender, null));
    executeTicks(game, 200);
    const cleaned = edge.filter((t) => game.owner(t) === defender);
    expect(cleaned.length).toBeGreaterThan(0);
    expect(cleaned.every((t) => !game.hasFallout(t))).toBe(true);
  });
});

describe("Frente Orbital — aircraft carriers", () => {
  const coastX = 7;
  let p1: Player;
  let p2: Player;

  beforeEach(async () => {
    game = await setup("half_land_half_ocean", { instantBuild: true }, [
      new PlayerInfo("p1", PlayerType.Human, null, "p1"),
      new PlayerInfo("p2", PlayerType.Human, null, "p2"),
    ]);
    p1 = game.player("p1");
    p2 = game.player("p2");
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x <= coastX; x++) p1.conquer(game.ref(x, y));
    }
    for (let y = 8; y < 16; y++) {
      for (let x = 0; x <= coastX; x++) p2.conquer(game.ref(x, y));
    }
    p1.addGold(500_000_000n);
    p2.addGold(500_000_000n);
    executeTicks(game, 50);
  });

  test("carriers need a port, hold their point and are capped at 3", () => {
    constructionExecution(game, p1, 12, 3, UnitType.AircraftCarrier);
    expect(p1.units(UnitType.AircraftCarrier)).toHaveLength(0);

    constructionExecution(game, p1, coastX, 3, UnitType.Port);
    for (let i = 0; i < 4; i++) {
      constructionExecution(game, p1, 12, 3 + i, UnitType.AircraftCarrier);
    }
    const carriers = p1.units(UnitType.AircraftCarrier);
    expect(carriers).toHaveLength(3);
    executeTicks(game, 30);
    expect(carriers[0].tile()).toBe(game.ref(12, 3));
    executeTicks(game, 10);
    expect(carriers[0].tile()).toBe(game.ref(12, 3));
  });

  test("carriers host fighters and a railgun, shoot ships and repair", () => {
    constructionExecution(game, p1, coastX, 3, UnitType.Port);
    constructionExecution(game, p1, 13, 2, UnitType.AircraftCarrier);
    executeTicks(game, 30);
    const carrier = p1.units(UnitType.AircraftCarrier)[0];
    expect(carrier.tile()).toBe(game.ref(13, 2));

    // Fighters can take off from the carrier.
    constructionExecution(game, p1, 13, 2, UnitType.Fighter);
    expect(p1.units(UnitType.Fighter)[0].targetUnit()).toBe(carrier);

    // A railgun mounted on it.
    constructionExecution(game, p1, 13, 2, UnitType.Railgun);
    const gun = p1.units(UnitType.Railgun)[0];
    expect(gun.targetUnit()).toBe(carrier);

    // Flak hits an enemy warship that comes close.
    constructionExecution(game, p2, coastX, 12, UnitType.Port);
    const warship = p2.buildUnit(UnitType.Warship, game.ref(12, 6), {
      patrolTile: game.ref(12, 6),
    });
    game.addExecution(new WarshipExecution(warship));
    const warshipMax = game.config().unitInfo(UnitType.Warship).maxHealth!;
    executeTicks(game, 40);
    expect(!warship.isActive() || warship.health() < warshipMax).toBe(true);
    if (warship.isActive()) warship.delete(false);

    // Badly damaged: sails to port, repairs, returns to its post.
    const max = game.config().unitInfo(UnitType.AircraftCarrier).maxHealth!;
    carrier.modifyHealth(-(max * 0.7));
    executeTicks(game, 300);
    expect(carrier.health()).toBe(max);
    executeTicks(game, 60);
    expect(carrier.tile()).toBe(game.ref(13, 2));
    expect(gun.tile()).toBe(carrier.tile());
  });
});
