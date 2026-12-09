import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import {
  FrenteEventUpdate,
  GameUpdate,
  GameUpdateType,
} from "@openfront/engine-api/game/GameUpdates";
import { AlliesOnlyTradeExecution } from "@openfront/engine/execution/AlliesOnlyTradeExecution";
import { AttackExecution } from "@openfront/engine/execution/AttackExecution";
import { PlayerExecution } from "@openfront/engine/execution/PlayerExecution";
import { RandomEventsExecution } from "@openfront/engine/execution/RandomEventsExecution";
import {
  alliedTradeGold,
  emFieldRadius,
  flyToward,
} from "@openfront/engine/execution/StrikeUtil";
import { UpgradeStructureExecution } from "@openfront/engine/execution/UpgradeStructureExecution";
import { WarshipExecution } from "@openfront/engine/execution/WarshipExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { constructionExecution, executeTicks } from "./util/utils";

// Frente Orbital: aviones comerciales, base militar, cazas, portaaviones,
// cañón de rieles, escudo de pulso, niveles y eventos aleatorios.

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
    // It charges on the gun for 10 s before firing.
    const shot = game.units(UnitType.RailgunShot)[0];
    expect(shot.tile()).toBe(gun.tile());
    executeTicks(game, game.config().railgunChargeTicks() - 10);
    expect(shot.tile()).toBe(gun.tile());
    expect(game.owner(target)).toBe(defender);
    executeTicks(game, 30);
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

  test("the EM zone locks the land, shrinks for 5 minutes and is gone", () => {
    constructionExecution(game, attacker, 10, 10, UnitType.Railgun);
    // Hit the corner of the defender's land so part of it survives.
    constructionExecution(game, attacker, 120, 120, UnitType.RailgunShot);
    executeTicks(game, game.config().railgunChargeTicks() + 20);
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
    executeTicks(game, 30);
    // Everything still inside the (slowly shrinking) zone stays locked.
    const f0 = game.units(UnitType.EMField)[0];
    const r0 = emFieldRadius(game, f0);
    const inside = edge.filter(
      (t) => game.euclideanDistSquared(t, f0.tile()) < r0 * r0,
    );
    expect(inside.length).toBeGreaterThan(edge.length / 2);
    expect(inside.every((t) => !game.hasOwner(t))).toBe(true);

    // Halfway through it has shrunk and the outer ring is clean again.
    const field = game.units(UnitType.EMField)[0];
    const max = game.config().unitInfo(UnitType.EMField).maxHealth!;
    executeTicks(game, game.config().emFieldLockTicks() / 2);
    expect(field.health()).toBeLessThan(max * 0.6);
    expect(edge.every((t) => !game.hasFallout(t))).toBe(true);
    expect(game.hasFallout(game.ref(120, 120))).toBe(true);

    executeTicks(game, game.config().emFieldLockTicks() / 2 + 20);
    expect(game.units(UnitType.EMField)).toHaveLength(0);
    expect(game.hasFallout(game.ref(120, 120))).toBe(false);
    defender.addTroops(500_000);
    game.addExecution(new AttackExecution(400_000, defender, null));
    executeTicks(game, 200);
    expect(edge.some((t) => game.owner(t) === defender)).toBe(true);
  });
});

describe("Frente Orbital — trade with allies only", () => {
  beforeEach(landGame);

  test("allies-only trade blocks everyone but allies, who earn a bonus", () => {
    expect(attacker.canTrade(defender)).toBe(true);
    game.addExecution(new AlliesOnlyTradeExecution(attacker, true));
    executeTicks(game, 2);
    expect(attacker.alliesOnlyTrade()).toBe(true);
    expect(attacker.canTrade(defender)).toBe(false);
    expect(defender.canTrade(attacker)).toBe(false);

    const req = attacker.createAllianceRequest(defender);
    req?.accept();
    expect(attacker.isAlliedWith(defender)).toBe(true);
    expect(attacker.canTrade(defender)).toBe(true);
    expect(alliedTradeGold(game, attacker, defender, 1000n)).toBe(1150n);

    game.addExecution(new AlliesOnlyTradeExecution(attacker, false));
    executeTicks(game, 2);
    expect(attacker.alliesOnlyTrade()).toBe(false);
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

    // At most 4 fighters per carrier.
    for (let i = 0; i < 5; i++) {
      constructionExecution(game, p1, 13, 2, UnitType.Fighter);
    }
    expect(p1.units(UnitType.Fighter)).toHaveLength(4);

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

  test("a carrier-mounted railgun survives on the water and fires", () => {
    game.addExecution(new PlayerExecution(p1));
    game.addExecution(new PlayerExecution(p2));
    constructionExecution(game, p1, coastX, 3, UnitType.Port);
    constructionExecution(game, p1, 13, 2, UnitType.AircraftCarrier);
    executeTicks(game, 30);
    const carrier = p1.units(UnitType.AircraftCarrier)[0];
    constructionExecution(game, p1, 13, 2, UnitType.Railgun);
    executeTicks(game, 20);
    const gun = p1.units(UnitType.Railgun)[0];
    expect(gun?.isActive()).toBe(true);
    expect(gun.tile()).toBe(carrier.tile());

    constructionExecution(game, p1, 3, 12, UnitType.RailgunShot);
    // The blast covers this tiny map, so watch for the EM zone as it lands.
    let emZone = false;
    for (let i = 0; i < game.config().railgunChargeTicks() + 40; i++) {
      executeTicks(game, 1);
      emZone ||= game.units(UnitType.EMField).length > 0;
    }
    expect(gun.isInCooldown()).toBe(true);
    expect(emZone).toBe(true);
  });
});

describe("Frente Orbital — pulse shield, levels and random events", () => {
  beforeEach(landGame);

  test("a pulse shield mounts on a SAM and deflects, stops or fails slugs", () => {
    constructionExecution(game, defender, 170, 170, UnitType.SAMLauncher);
    constructionExecution(game, defender, 171, 171, UnitType.PulseShield);
    const sam = defender.units(UnitType.SAMLauncher)[0];
    const shield = defender.units(UnitType.PulseShield)[0];
    expect(shield.tile()).toBe(sam.tile());

    const kinds: string[] = [];
    const add = game.addUpdate.bind(game);
    game.addUpdate = (u: GameUpdate) => {
      if (u.type === GameUpdateType.FrenteEvent) {
        kinds.push((u as FrenteEventUpdate).kind);
      }
      add(u);
    };
    constructionExecution(game, attacker, 10, 10, UnitType.Railgun);
    const gun = attacker.units(UnitType.Railgun)[0];
    for (let i = 0; i < 20; i++) {
      defender.conquer(game.ref(172, 172));
      if (defender.units(UnitType.PulseShield).length === 0) {
        constructionExecution(game, defender, 172, 172, UnitType.PulseShield);
      }
      if (gun.isInCooldown()) gun.reloadMissile();
      constructionExecution(game, attacker, 172, 172, UnitType.RailgunShot);
      executeTicks(game, game.config().railgunChargeTicks() + 30);
    }
    expect(kinds).toContain("shield_deflect");
    expect(kinds).toContain("shield_stop");
    expect(kinds).toContain("shield_fail");
    expect(kinds).toContain("railgun_fire");
  });

  test("structures stop at level 15", () => {
    constructionExecution(game, attacker, 20, 20, UnitType.City);
    const city = attacker.units(UnitType.City)[0];
    game.addExecution(new UpgradeStructureExecution(attacker, city.id(), 30));
    executeTicks(game, 2);
    expect(city.level()).toBe(game.config().maxStructureLevel());
    expect(attacker.canUpgradeUnit(city)).toBe(false);
  });

  test("random events bring storms that slow planes and crises that cut income", () => {
    game.addExecution(new RandomEventsExecution());
    game.addExecution(new PlayerExecution(attacker));
    game.addExecution(new PlayerExecution(defender));
    executeTicks(game, 2);
    const weather = game.frenteWeather()!;
    expect(weather).not.toBeNull();

    // A storm halves a plane's speed.
    const plane = {
      t: game.ref(50, 50),
      tile() {
        return this.t;
      },
      move(t: number) {
        this.t = t;
      },
    };
    weather.storms.push({
      id: 99,
      x: 50,
      y: 50,
      radius: 20,
      dx: 0,
      dy: 0,
      endTick: game.ticks() + 1000,
    });
    flyToward(game, plane, game.ref(150, 50), 10);
    expect(game.x(plane.tile())).toBe(55);
    weather.storms = [];

    // A crisis halves the worker income.
    const gain = (p: typeof attacker) => {
      const before = p.gold();
      executeTicks(game, 10);
      return Number(p.gold() - before);
    };
    const normal = gain(attacker);
    weather.crises.push({
      player: attacker.smallID(),
      endTick: game.ticks() + 1000,
    });
    const inCrisis = gain(attacker);
    expect(inCrisis).toBeLessThan(normal * 0.6);
    weather.crises = [];

    // Left alone, events keep happening.
    executeTicks(
      game,
      Math.ceil(game.config().randomEvents().everyTicks * 1.4),
    );
    expect(weather.storms.length + weather.crises.length).toBeGreaterThan(0);
  });
});
