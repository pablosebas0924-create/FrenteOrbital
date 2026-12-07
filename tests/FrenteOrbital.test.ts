import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { BomberExecution } from "@openfront/engine/execution/BomberExecution";
import { OrbitalStrikeExecution } from "@openfront/engine/execution/OrbitalStrikeExecution";
import { SatelliteExecution } from "@openfront/engine/execution/SatelliteExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { constructionExecution, executeTicks } from "./util/utils";

// Frente Orbital: aeropuertos, bombarderos, satélites y cañón orbital.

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

describe("Frente Orbital", () => {
  beforeEach(async () => {
    game = await setup("plains", { instantBuild: true }, [
      new PlayerInfo("attacker", PlayerType.Human, null, "attacker"),
      new PlayerInfo("defender", PlayerType.Human, null, "defender"),
    ]);
    attacker = game.player("attacker");
    defender = game.player("defender");
    claimSquare(attacker, 0, 0, 30);
    claimSquare(defender, 50, 50, 40);
    attacker.addGold(100_000_000n);
    defender.addGold(100_000_000n);
    defender.addTroops(100_000);
  });

  test("an airport sends a bomber that hits and comes home", () => {
    constructionExecution(game, attacker, 5, 5, UnitType.Airport);
    expect(attacker.units(UnitType.Airport)).toHaveLength(1);
    constructionExecution(game, defender, 70, 70, UnitType.City);
    const city = defender.units(UnitType.City)[0];
    city.increaseLevel();
    expect(city.level()).toBe(2);

    const troopsBefore = defender.troops();
    game.addExecution(new BomberExecution(attacker, game.ref(70, 70)));
    executeTicks(game, 2);
    expect(attacker.units(UnitType.Bomber)).toHaveLength(1);
    const airport = attacker.units(UnitType.Airport)[0];
    expect(airport.isInCooldown()).toBe(true);

    // A second sortie can't take off while the only squadron is out.
    game.addExecution(new BomberExecution(attacker, game.ref(60, 60)));
    executeTicks(game, 2);
    expect(attacker.units(UnitType.Bomber)).toHaveLength(1);

    executeTicks(game, 60);
    expect(city.level()).toBe(1);
    expect(defender.troops()).toBeLessThan(troopsBefore);
    // Bombs don't conquer land.
    expect(game.owner(game.ref(70, 70))).toBe(defender);

    executeTicks(game, 60);
    expect(attacker.units(UnitType.Bomber)).toHaveLength(0);

    // Refuelled after the cooldown.
    executeTicks(game, game.config().airportCooldown());
    expect(airport.isInCooldown()).toBe(false);
  });

  test("enemy SAMs shoot bombers down", () => {
    constructionExecution(game, attacker, 5, 5, UnitType.Airport);
    constructionExecution(game, defender, 60, 60, UnitType.SAMLauncher);
    constructionExecution(game, defender, 62, 62, UnitType.SAMLauncher);
    executeTicks(game, 5);
    game.addExecution(new BomberExecution(attacker, game.ref(75, 75)));
    executeTicks(game, 80);
    expect(attacker.units(UnitType.Bomber)).toHaveLength(0);
    const sams = defender.units(UnitType.SAMLauncher);
    expect(sams.some((s) => s.isInCooldown())).toBe(true);
  });

  test("can't bomb your own land", () => {
    constructionExecution(game, attacker, 5, 5, UnitType.Airport);
    game.addExecution(new BomberExecution(attacker, game.ref(10, 10)));
    executeTicks(game, 3);
    expect(attacker.units(UnitType.Bomber)).toHaveLength(0);
  });

  test("satellites need a space port, orbit, pay gold and are capped", () => {
    game.addExecution(new SatelliteExecution(attacker, game.ref(5, 5)));
    executeTicks(game, 2);
    expect(attacker.units(UnitType.Satellite)).toHaveLength(0);

    constructionExecution(game, attacker, 8, 8, UnitType.SpacePort);
    expect(attacker.units(UnitType.SpacePort)).toHaveLength(1);

    const max = game.config().maxSatellitesPerPlayer();
    for (let i = 0; i < max + 1; i++) {
      game.addExecution(new SatelliteExecution(attacker, game.ref(5, 5)));
      executeTicks(game, 2);
    }
    expect(attacker.units(UnitType.Satellite)).toHaveLength(max);

    const sat = attacker.units(UnitType.Satellite)[0];
    const start = sat.tile();
    const goldBefore = attacker.gold();
    executeTicks(game, 20);
    expect(sat.tile()).not.toBe(start);
    expect(attacker.gold()).toBeGreaterThan(goldBefore);
  });

  test("the orbital cannon burns enemy land after a warning", () => {
    constructionExecution(game, attacker, 8, 8, UnitType.SpacePort);
    game.addExecution(new SatelliteExecution(attacker, game.ref(5, 5)));
    executeTicks(game, 3);
    const sat = attacker.units(UnitType.Satellite)[0];
    expect(sat).toBeDefined();

    constructionExecution(game, defender, 70, 70, UnitType.DefensePost);
    const target = game.ref(70, 70);
    game.addExecution(new OrbitalStrikeExecution(attacker, target));
    executeTicks(game, 2);
    expect(attacker.units(UnitType.OrbitalStrike)).toHaveLength(1);
    expect(sat.isInCooldown()).toBe(true);
    // Still standing during the warning.
    expect(game.owner(target)).toBe(defender);

    executeTicks(game, game.config().orbitalStrikeDelay() + 2);
    expect(attacker.units(UnitType.OrbitalStrike)).toHaveLength(0);
    expect(game.owner(target).isPlayer()).toBe(false);
    expect(defender.units(UnitType.DefensePost)).toHaveLength(0);

    // No second shot until the satellite recharges.
    game.addExecution(new OrbitalStrikeExecution(attacker, game.ref(60, 60)));
    executeTicks(game, 2);
    expect(attacker.units(UnitType.OrbitalStrike)).toHaveLength(0);
    executeTicks(game, game.config().orbitalStrikeCooldown());
    expect(sat.isInCooldown()).toBe(false);
  });
});
