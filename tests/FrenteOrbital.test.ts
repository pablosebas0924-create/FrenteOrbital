import {
  PlayerBuildableUnitType,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import {
  FrenteEventUpdate,
  GameUpdate,
  GameUpdateType,
} from "@openfront/engine-api/game/GameUpdates";
import { IntentSchema } from "@openfront/engine-api/Schemas";
import { Config } from "@openfront/engine-lib/configuration/Config";
import {
  ALIEN_DESCENT_TICKS,
  AlienInvasionExecution,
  ALIEN_NAME,
  alienPlayerId,
} from "@openfront/engine/execution/AlienInvasionExecution";
import { AlliesOnlyTradeExecution } from "@openfront/engine/execution/AlliesOnlyTradeExecution";
import { AttackExecution } from "@openfront/engine/execution/AttackExecution";
import { MoveWarshipExecution } from "@openfront/engine/execution/MoveWarshipExecution";
import { PlayerExecution } from "@openfront/engine/execution/PlayerExecution";
import { RandomEventsExecution } from "@openfront/engine/execution/RandomEventsExecution";
import { ResearchExecution } from "@openfront/engine/execution/ResearchExecution";
import {
  alliedTradeGold,
  emFieldRadius,
  flyToward,
} from "@openfront/engine/execution/StrikeUtil";
import { submarineVisibleTo } from "@openfront/engine/execution/SubmarineExecution";
import { TechTreeExecution } from "@openfront/engine/execution/TechTreeExecution";
import { UpgradeStructureExecution } from "@openfront/engine/execution/UpgradeStructureExecution";
import { WarshipExecution } from "@openfront/engine/execution/WarshipExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { TestConfig } from "./util/TestConfig";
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

  test("scrapping the railgun and building another doesn't skip its reload", () => {
    constructionExecution(game, attacker, 10, 10, UnitType.Railgun);
    constructionExecution(game, defender, 175, 175, UnitType.City);
    constructionExecution(game, attacker, 175, 175, UnitType.RailgunShot);
    const firedAt = attacker.railgunFiredAt();
    expect(firedAt).not.toBeNull();
    executeTicks(game, game.config().railgunChargeTicks() + 30);

    // Scrap it and put up a new one at once: still reloading.
    attacker.units(UnitType.Railgun)[0].delete(false);
    executeTicks(game, 2);
    constructionExecution(game, attacker, 20, 20, UnitType.Railgun);
    const fresh = attacker.units(UnitType.Railgun)[0];
    expect(fresh.isInCooldown()).toBe(true);
    constructionExecution(game, attacker, 160, 160, UnitType.RailgunShot);
    expect(game.units(UnitType.RailgunShot)).toHaveLength(0);

    // Reloaded on the original schedule, not a fresh one.
    executeTicks(
      game,
      game.config().railgunCooldown() - (game.ticks() - firedAt!) + 2,
    );
    expect(fresh.isInCooldown()).toBe(false);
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

  test("carriers need a port, hold their point, move on orders and are capped at 2", () => {
    constructionExecution(game, p1, 12, 3, UnitType.AircraftCarrier);
    expect(p1.units(UnitType.AircraftCarrier)).toHaveLength(0);

    constructionExecution(game, p1, coastX, 3, UnitType.Port);
    for (let i = 0; i < 4; i++) {
      constructionExecution(game, p1, 12, 3 + i, UnitType.AircraftCarrier);
    }
    const carriers = p1.units(UnitType.AircraftCarrier);
    expect(carriers).toHaveLength(2);
    executeTicks(game, 30);
    expect(carriers[0].tile()).toBe(game.ref(12, 3));
    executeTicks(game, 10);
    expect(carriers[0].tile()).toBe(game.ref(12, 3));

    // Sent elsewhere: it sails there and holds the new point.
    game.addExecution(
      new MoveWarshipExecution(p1, [carriers[0].id()], game.ref(14, 12)),
    );
    executeTicks(game, 40);
    expect(carriers[0].tile()).toBe(game.ref(14, 12));
    executeTicks(game, 10);
    expect(carriers[0].tile()).toBe(game.ref(14, 12));
  });

  test("submarines leave a port, dive, stay hidden and launch the MIRVs", () => {
    constructionExecution(game, p1, coastX, 3, UnitType.Port);
    (game.config() as TestConfig).setMirvLauncher(UnitType.Submarine);
    // Real games use submarines; TestConfig keeps silos for the older tests.
    expect(Config.prototype.mirvLauncher.call(game.config())).toBe(
      UnitType.Submarine,
    );
    constructionExecution(game, p1, coastX, 5, UnitType.MissileSilo);
    // A MIRV can't leave a silo any more.
    expect(p1.canBuild(UnitType.MIRV, game.ref(2, 12))).toBe(false);

    for (let i = 0; i < 3; i++) {
      constructionExecution(game, p1, 13, 3 + i, UnitType.Submarine);
    }
    const subs = p1.units(UnitType.Submarine);
    expect(subs).toHaveLength(2);
    const sub = subs[0];
    executeTicks(game, 2);
    expect(sub.reachedTarget()).toBe(true); // surfaced on launch
    executeTicks(game, game.config().submarineSurfaceTicks() + 5);
    expect(sub.reachedTarget()).toBe(false); // dived
    expect(submarineVisibleTo(game, sub, p2)).toBe(false);
    expect(submarineVisibleTo(game, sub, p1)).toBe(true);

    // The MIRV leaves from the submarine, which surfaces.
    const from = p1.canBuild(UnitType.MIRV, game.ref(2, 12));
    const launcher = subs.find((s) => s.tile() === from)!;
    expect(launcher).toBeDefined();
    launcher.launch(); // what MIRVExecution does to its launcher
    executeTicks(game, 1);
    expect(launcher.isInCooldown()).toBe(true);
    expect(launcher.reachedTarget()).toBe(true);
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

  test("a fighter bought next to a full carrier takes off from a base instead", () => {
    constructionExecution(game, p1, coastX, 3, UnitType.Port);
    constructionExecution(game, p1, 13, 2, UnitType.AircraftCarrier);
    executeTicks(game, 30);
    const carrier = p1.units(UnitType.AircraftCarrier)[0];
    const perCarrier = game.config().maxFightersPerCarrier();
    for (let i = 0; i < perCarrier; i++) {
      constructionExecution(game, p1, 13, 2, UnitType.Fighter);
    }
    expect(p1.units(UnitType.Fighter)).toHaveLength(perCarrier);

    // Room for a base on this tiny map (structures keep 15 tiles apart).
    p1.units(UnitType.Port)[0].delete(false);
    constructionExecution(game, p1, 2, 2, UnitType.MilitaryBase);
    const base = p1.units(UnitType.MilitaryBase)[0];
    // The carrier is nearest to the click, but full: the base takes it.
    expect(p1.canBuild(UnitType.Fighter, game.ref(13, 2))).toBe(base.tile());
    constructionExecution(game, p1, 13, 2, UnitType.Fighter);
    const fighters = p1.units(UnitType.Fighter);
    expect(fighters).toHaveLength(perCarrier + 1);
    expect(fighters.filter((f) => f.targetUnit() === carrier)).toHaveLength(
      perCarrier,
    );
    expect(fighters.filter((f) => f.targetUnit() === base)).toHaveLength(1);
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

  test("each level of a pulse shield costs 1.8 times the last", () => {
    constructionExecution(game, defender, 170, 170, UnitType.PulseShield);
    const shield = defender.units(UnitType.PulseShield)[0];
    const offer = () =>
      defender
        .buildableUnits(shield.tile(), [UnitType.PulseShield])
        .find((b) => b.type === UnitType.PulseShield)!;

    // Not enough for level 2, though it would do for a new shield.
    defender.setGold(3_599_999n);
    expect(defender.canUpgradeUnit(shield)).toBe(false);
    expect(offer().canUpgrade).toBe(false);
    expect(offer().cost).toBe(3_600_000n);

    defender.setGold(3_600_000n + 6_480_000n + 5n);
    expect(offer().canUpgrade).toBe(shield.id());
    expect(offer().upgradeCosts!.slice(0, 2)).toEqual([
      3_600_000n,
      10_080_000n,
    ]);
    // Asked for five levels, it gets the two it can pay.
    game.addExecution(new UpgradeStructureExecution(defender, shield.id(), 5));
    executeTicks(game, 2);
    expect(shield.level()).toBe(3);
    expect(defender.gold()).toBe(5n);

    // A new shield costs the same however many there are.
    expect(game.unitInfo(UnitType.PulseShield).cost(game, defender)).toBe(
      2_000_000n,
    );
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
    const kinds: string[] = [];
    const add = game.addUpdate.bind(game);
    game.addUpdate = (u: GameUpdate) => {
      if (u.type === GameUpdateType.FrenteEvent) {
        kinds.push((u as FrenteEventUpdate).kind);
      }
      add(u);
    };
    executeTicks(
      game,
      Math.ceil(game.config().randomEvents().everyTicks * 1.4),
    );
    expect(kinds.length).toBeGreaterThan(0);
  });
});

describe("Frente Orbital — natural phenomena", () => {
  beforeEach(landGame);

  function events(): RandomEventsExecution {
    const exec = new RandomEventsExecution();
    game.addExecution(exec);
    executeTicks(game, 1);
    return exec;
  }

  test("each game draws its own phenomena (seeded by game, not by map)", async () => {
    // What five phenomena announce (kind and place), drawn with `seed`.
    async function draw(seed: number): Promise<string[]> {
      await landGame();
      const seen: string[] = [];
      const add = game.addUpdate.bind(game);
      game.addUpdate = (u: GameUpdate) => {
        if (u.type === GameUpdateType.FrenteEvent) {
          const e = u as FrenteEventUpdate;
          seen.push(`${e.kind}@${e.tile ?? "-"}`);
        }
        add(u);
      };
      const exec = new RandomEventsExecution(seed);
      game.addExecution(exec);
      executeTicks(game, 1);
      for (let i = 0; i < 5; i++) exec.startPhenomenon(game.ticks(), "common");
      return seen;
    }
    const a = await draw(1234);
    expect(a.length).toBeGreaterThan(0);
    expect(await draw(1234)).toEqual(a);
    expect(await draw(98765)).not.toEqual(a);
  });

  test("an earthquake breaks structures, most near the epicentre", () => {
    const exec = events();
    for (let i = 0; i < 6; i++) {
      constructionExecution(game, defender, 160 + i * 3, 170, UnitType.City);
    }
    const before = defender
      .units(UnitType.City)
      .reduce((s, c) => s + c.level(), 0);
    exec.quake(game.ref(168, 170), game.ticks());
    const after = defender
      .units(UnitType.City)
      .reduce((s, c) => s + c.level(), 0);
    expect(after).toBeLessThan(before);
  });

  test("a volcano wipes out what's around it and grounds planes in its ash", () => {
    const exec = events();
    constructionExecution(game, defender, 175, 175, UnitType.City);
    exec.erupt(game.ref(175, 175), game.ticks(), 600);
    expect(defender.units(UnitType.City)).toHaveLength(0);
    expect(game.hasFallout(game.ref(175, 175))).toBe(true);
    expect(game.frenteWeather()!.ash).toHaveLength(1);
    // A fighter can't take off from a base under the ash.
    constructionExecution(game, defender, 160, 190, UnitType.MilitaryBase);
    constructionExecution(game, defender, 160, 190, UnitType.Fighter);
    expect(defender.units(UnitType.Fighter)).toHaveLength(0);
  });

  test("wildfires burn vegetation and slow conquest; rarity draws follow the weights", () => {
    const exec = events();
    const weather = game.frenteWeather()!;
    exec.startPhenomenon(game.ticks(), "common", "wildfire");
    expect(weather.fires).toHaveLength(1);
    const f = weather.fires[0];
    expect(weather.burning(game.ref(f.x, f.y))).toBe(true);
    expect(weather.slowsExpansion(game.ref(f.x, f.y))).toBe(true);
    executeTicks(game, 60);
    expect(weather.fires[0].radius).toBeGreaterThan(2);

    // Only very rare allowed: always a volcano (or a quake without mountains).
    game.config().gameConfig().randomEvents = {
      common: 0,
      uncommon: 0,
      rare: 0,
      veryRare: 100,
    };
    const kinds: string[] = [];
    const add = game.addUpdate.bind(game);
    game.addUpdate = (u: GameUpdate) => {
      if (u.type === GameUpdateType.FrenteEvent) {
        kinds.push((u as FrenteEventUpdate).kind);
      }
      add(u);
    };
    exec.startPhenomenon(game.ticks(), "very_rare");
    // Announced first (or a quake on a map without mountains).
    expect(["volcano_warning", "quake_warning"]).toContain(
      kinds[kinds.length - 1],
    );
  });
});

describe("Frente Orbital — warnings, civil defence and crises", () => {
  /** Records the Frente events from now on. */
  function recordEvents(): FrenteEventUpdate[] {
    const seen: FrenteEventUpdate[] = [];
    const add = game.addUpdate.bind(game);
    game.addUpdate = (u: GameUpdate) => {
      if (u.type === GameUpdateType.FrenteEvent) {
        seen.push(u as FrenteEventUpdate);
      }
      add(u);
    };
    return seen;
  }

  function events(seed = 0): RandomEventsExecution {
    const exec = new RandomEventsExecution(seed);
    game.addExecution(exec);
    executeTicks(game, 1);
    return exec;
  }

  /** Researches the next levels of `branch`, waiting for each. */
  function research(p: Player, branch: "civil", levels: number) {
    game.addExecution(new TechTreeExecution());
    for (let i = 0; i < levels; i++) {
      game.addExecution(new ResearchExecution(p, branch));
      executeTicks(game, 1803);
    }
  }

  async function techGame() {
    game = await setup("big_plains", { instantBuild: true, techTree: true }, [
      new PlayerInfo("attacker", PlayerType.Human, null, "attacker"),
      new PlayerInfo("defender", PlayerType.Human, null, "defender"),
    ]);
    attacker = game.player("attacker");
    defender = game.player("defender");
    claimSquare(attacker, 0, 0, 40);
    claimSquare(defender, 150, 150, 50);
    attacker.addGold(500_000_000n);
    defender.addGold(500_000_000n);
  }

  test("a quake is announced where it will strike, and strikes later", async () => {
    await landGame();
    const exec = events();
    const seen = recordEvents();
    exec.startPhenomenon(game.ticks(), "uncommon", "quake");
    const warning = seen.find((e) => e.kind === "quake_warning");
    expect(warning).toBeDefined();
    const delay = game.config().quakeWarningTicks();
    expect(warning!.points?.[1]).toBe(delay);
    expect(seen.some((e) => e.kind === "quake")).toBe(false);

    executeTicks(game, delay + 1);
    const quake = seen.find((e) => e.kind === "quake");
    expect(quake).toBeDefined();
    expect(quake!.tile).toBe(warning!.tile);
    expect(quake!.points?.[0]).toBe(warning!.points?.[0]);
  });

  test("a volcano is announced before it erupts", async () => {
    await landGame();
    const exec = events();
    const seen = recordEvents();
    exec.startPhenomenon(game.ticks(), "very_rare", "volcano");
    const warning = seen.find(
      (e) => e.kind === "volcano_warning" || e.kind === "quake_warning",
    );
    expect(warning).toBeDefined();
    const strikes = warning!.kind === "volcano_warning" ? "volcano" : "quake";
    expect(seen.some((e) => e.kind === strikes)).toBe(false);
    executeTicks(game, warning!.points![1] + 1);
    expect(seen.find((e) => e.kind === strikes)?.tile).toBe(warning!.tile);
  });

  test("a hurricane heading for land forecasts its landfall", async () => {
    game = await setup("half_land_half_ocean", { instantBuild: true }, [
      new PlayerInfo("p1", PlayerType.Human, null, "p1"),
    ]);
    const exec = events();
    exec.startPhenomenon(game.ticks(), "rare", "hurricane");
    const h = game.frenteWeather()!.hurricanes[0];
    expect(h).toBeDefined();
    // Put it at sea a little way off the coast, sailing straight at it.
    const y = 5;
    let coast = 0;
    while (coast < game.width() && game.isLand(game.ref(coast, y))) coast++;
    const landOnLeft = coast > 0 && coast < game.width();
    h.y = y;
    h.dy = 0;
    if (landOnLeft) {
      h.x = Math.min(game.width() - 1, coast + 20);
      h.dx = -1;
    } else {
      let sea = 0;
      while (game.isLand(game.ref(sea, y)) === false) sea++;
      h.x = Math.max(0, sea - 20);
      h.dx = 1;
    }
    h.warned = false;
    h.landfall = false;
    const seen = recordEvents();
    executeTicks(game, 2);
    const warning = seen.find((e) => e.kind === "hurricane_warning");
    expect(warning).toBeDefined();
    expect(game.isLand(warning!.tile!)).toBe(true);
    // Only once per heading.
    executeTicks(game, 5);
    expect(seen.filter((e) => e.kind === "hurricane_warning")).toHaveLength(1);
  });

  test("quake-proof building (civil defence 1) halves quake damage", async () => {
    // The same quake on the same cities, with and without the research.
    async function levelsLost(seismic: boolean): Promise<number> {
      await techGame();
      if (seismic) research(defender, "civil", 1);
      expect(defender.techLevels().civil).toBe(seismic ? 1 : 0);
      for (let i = 0; i < 12; i++) {
        for (let j = 0; j < 3; j++) {
          constructionExecution(
            game,
            defender,
            156 + i * 3,
            165 + j * 6,
            UnitType.City,
          );
        }
      }
      const total = () =>
        defender.units(UnitType.City).reduce((s, c) => s + c.level(), 0);
      const before = total();
      const exec = events(4242);
      for (let k = 0; k < 4; k++) {
        exec.quake(game.ref(173, 171), game.ticks(), 14);
      }
      return before - total();
    }
    const normal = await levelsLost(false);
    const proof = await levelsLost(true);
    expect(normal).toBeGreaterThan(0);
    expect(proof).toBeLessThan(normal);
  });

  test("quake-proof harbours survive a tsunami with one level less", async () => {
    game = await setup(
      "half_land_half_ocean",
      { instantBuild: true, techTree: true },
      [new PlayerInfo("p1", PlayerType.Human, null, "p1")],
    );
    const p1 = game.player("p1");
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x <= 7; x++) p1.conquer(game.ref(x, y));
    }
    p1.addGold(500_000_000n);
    research(p1, "civil", 1);
    const exec = events();
    constructionExecution(game, p1, 7, 3, UnitType.Port);
    const port = p1.units(UnitType.Port)[0];
    port.increaseLevel();
    expect(port.level()).toBe(2);
    exec.tsunami(12, 3);
    expect(p1.units(UnitType.Port)).toHaveLength(1);
    expect(port.level()).toBe(1);
  });

  test("crises hit the strongest nation, and relief (civil defence 2) softens them", async () => {
    await techGame();
    // The defender holds more land: the crisis goes for it.
    expect(defender.numTilesOwned()).toBeGreaterThan(attacker.numTilesOwned());
    const exec = events();
    exec.startPhenomenon(game.ticks(), "common", "crisis");
    const weather = game.frenteWeather()!;
    expect(weather.crises.map((c) => c.player)).toEqual([defender.smallID()]);
    weather.crises = [];

    const config = game.config();
    expect(config.crisisIncomePercent(true)).toBeGreaterThan(
      config.crisisIncomePercent(false),
    );
    research(attacker, "civil", 2);
    expect(attacker.techLevels().civil).toBe(2);
    game.addExecution(new PlayerExecution(attacker));
    executeTicks(game, 2);
    const gain = () => {
      const before = attacker.gold();
      executeTicks(game, 10);
      return Number(attacker.gold() - before);
    };
    const normal = gain();
    weather.crises.push({
      player: attacker.smallID(),
      endTick: game.ticks() + 1000,
    });
    const inCrisis = gain();
    // Relief: 75 % of the income instead of 50 %.
    expect(inCrisis).toBeGreaterThan(normal * 0.6);
    expect(inCrisis).toBeLessThan(normal * 0.9);
  });
});

describe("Frente Orbital — sea phenomena", () => {
  let p1: Player;
  beforeEach(async () => {
    game = await setup("half_land_half_ocean", { instantBuild: true }, [
      new PlayerInfo("p1", PlayerType.Human, null, "p1"),
    ]);
    p1 = game.player("p1");
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x <= 7; x++) p1.conquer(game.ref(x, y));
    }
    p1.addGold(500_000_000n);
    executeTicks(game, 20);
  });

  test("a tsunami wrecks ports and docked ships; a hurricane batters warships", () => {
    const exec = new RandomEventsExecution();
    game.addExecution(exec);
    executeTicks(game, 1);
    constructionExecution(game, p1, 7, 3, UnitType.Port);
    constructionExecution(game, p1, 9, 10, UnitType.Warship);
    const warship = p1.units(UnitType.Warship)[0];
    const health = warship.health();
    exec.startPhenomenon(game.ticks(), "rare", "hurricane");
    const h = game.frenteWeather()!.hurricanes[0];
    h.x = game.x(warship.tile());
    h.y = game.y(warship.tile());
    h.dx = 0;
    h.dy = 0;
    executeTicks(game, 12);
    expect(warship.health()).toBeLessThan(health);

    exec.tsunami(12, 3);
    expect(p1.units(UnitType.Port)).toHaveLength(0);
  });

  test("every announced tsunami arrives, even after a second sea quake", () => {
    const kinds: string[] = [];
    const add = game.addUpdate.bind(game);
    game.addUpdate = (u: GameUpdate) => {
      if (u.type === GameUpdateType.FrenteEvent) {
        kinds.push((u as FrenteEventUpdate).kind);
      }
      add(u);
    };
    const exec = new RandomEventsExecution(7);
    game.addExecution(exec);
    executeTicks(game, 1);
    // Sea quakes in a row: each raises a tsunami about half the time.
    for (let i = 0; i < 8; i++) {
      exec.quake(game.ref(12 + (i % 3), 3 + i), game.ticks(), 4);
      executeTicks(game, 2);
    }
    const warned = kinds.filter((k) => k === "tsunami_warning").length;
    expect(warned).toBeGreaterThanOrEqual(2);
    executeTicks(game, 40);
    expect(kinds.filter((k) => k === "tsunami").length).toBe(warned);
  });
});

describe("Frente Orbital — tech tree and aliens", () => {
  test("with the tech tree on, units wait for their research", async () => {
    game = await setup("big_plains", { instantBuild: true, techTree: true }, [
      new PlayerInfo("attacker", PlayerType.Human, null, "attacker"),
    ]);
    attacker = game.player("attacker");
    claimSquare(attacker, 0, 0, 40);
    attacker.addGold(500_000_000n);
    game.addExecution(new TechTreeExecution());
    expect(attacker.hasTechFor(UnitType.AtomBomb)).toBe(false);
    expect(attacker.hasTechFor(UnitType.City)).toBe(true);
    constructionExecution(game, attacker, 10, 10, UnitType.MissileSilo);
    expect(attacker.units(UnitType.MissileSilo)).toHaveLength(0);

    const gold = attacker.gold();
    game.addExecution(new ResearchExecution(attacker, "nuclear"));
    executeTicks(game, 2);
    expect(attacker.research()?.branch).toBe("nuclear");
    expect(attacker.gold()).toBeLessThan(gold);
    // One research at a time.
    game.addExecution(new ResearchExecution(attacker, "naval"));
    executeTicks(game, 2);
    expect(attacker.research()?.branch).toBe("nuclear");

    executeTicks(game, 600);
    expect(attacker.techLevels().nuclear).toBe(1);
    // The build bar learns what is still locked from the buildables.
    const locked = (t: UnitType) =>
      attacker.buildableUnits(null, [t as PlayerBuildableUnitType])[0]
        ?.techLocked;
    expect(locked(UnitType.AtomBomb)).toBe(false);
    expect(locked(UnitType.HydrogenBomb)).toBe(true);
    // MIRVs aren't researched: a submarine unlocks them.
    expect(locked(UnitType.MIRV)).toBe(false);
    constructionExecution(game, attacker, 10, 10, UnitType.MissileSilo);
    expect(attacker.units(UnitType.MissileSilo)).toHaveLength(1);
    expect(attacker.hasTechFor(UnitType.HydrogenBomb)).toBe(false);
  });

  test("the air branch goes up to Mk II fighters, one level at a time", async () => {
    game = await setup("big_plains", { instantBuild: true, techTree: true }, [
      new PlayerInfo("attacker", PlayerType.Human, null, "attacker"),
    ]);
    attacker = game.player("attacker");
    claimSquare(attacker, 0, 0, 40);
    attacker.addGold(500_000_000n);
    game.addExecution(new TechTreeExecution());
    expect(attacker.hasTechFor(UnitType.Fighter)).toBe(false);
    for (const wait of [400, 800, 1200]) {
      game.addExecution(new ResearchExecution(attacker, "air"));
      executeTicks(game, wait + 3);
    }
    expect(attacker.techLevels().air).toBe(3);
    expect(attacker.hasTechFor(UnitType.Fighter)).toBe(true);
    // Nothing past the last level.
    expect(attacker.canStartResearch("air")).toBe(false);
  });

  test("aliens land, attack, can't be allied, and pay a bounty per ship", async () => {
    await landGame();
    game.addExecution(new PlayerExecution(attacker));
    game.addExecution(new PlayerExecution(defender));
    game.addExecution(new AlienInvasionExecution(true));
    executeTicks(game, 3);
    const alien = game.players().find((p) => p.isAlien());
    expect(alien).toBeDefined();
    expect(alien!.name()).toBe(ALIEN_NAME);
    expect(alien!.numTilesOwned()).toBeGreaterThan(0);
    const ships = alien!.units(UnitType.AlienShip);
    expect(ships.length).toBeGreaterThan(0);
    expect(attacker.canSendAllianceRequest(alien!)).toBe(false);
    // Attacking them is a valid intent (an ID out of the wire's format got
    // the attacker kicked with invalid_message).
    for (const id of [alien!.id(), alienPlayerId(2), alienPlayerId(99)]) {
      const attack = IntentSchema.safeParse({
        type: "attack",
        targetID: id,
        troops: 1000,
      });
      expect(attack.success, id).toBe(true);
    }

    const gold = attacker.gold();
    ships[0].modifyHealth(-100_000, attacker);
    expect(attacker.gold() - gold).toBe(game.config().alienBounty());
  });

  test("a mothership drops them on several random places, with buildings of their own", async () => {
    await landGame();
    game.addExecution(new PlayerExecution(attacker));
    game.addExecution(new PlayerExecution(defender));
    // A city of ours where they may come down.
    constructionExecution(game, defender, 170, 170, UnitType.City);
    const kinds: FrenteEventUpdate[] = [];
    const add = game.addUpdate.bind(game);
    game.addUpdate = (u: GameUpdate) => {
      if (u.type === GameUpdateType.FrenteEvent) {
        kinds.push(u as FrenteEventUpdate);
      }
      add(u);
    };
    // Not a test landing: the mothership shows up first.
    game.config().gameConfig().alienInvasion = {
      enabled: true,
      chance: 100,
      minute: 1,
    };
    game.addExecution(new AlienInvasionExecution(false, 4242));
    executeTicks(game, 605);
    const incoming = kinds.find((e) => e.kind === "alien_incoming");
    expect(incoming).toBeDefined();
    expect(game.players().some((p) => p.isAlien())).toBe(false);
    const sites = incoming!.points!;
    expect(sites.length).toBeGreaterThanOrEqual(2);
    // Then they come down at every site.
    executeTicks(game, ALIEN_DESCENT_TICKS + 2);
    const alien = game.players().find((p) => p.isAlien())!;
    expect(alien.name()).toBe("Aliens");
    for (const t of sites) expect(game.owner(t)).toBe(alien);
    // Their own spire and beam tower at each site, and none of ours.
    const own = alien.units(UnitType.DefensePost, UnitType.SAMLauncher);
    expect(own.length).toBe(sites.length * 2);
    // A human structure they take is torn down.
    const city = defender.units(UnitType.City)[0];
    if (city !== undefined) {
      alien.conquer(city.tile());
      executeTicks(game, 12);
      expect(alien.units(UnitType.City)).toHaveLength(0);
      expect(city.isActive()).toBe(false);
    }
    expect(
      alien.units(UnitType.DefensePost, UnitType.SAMLauncher),
    ).toHaveLength(sites.length * 2);
  });

  test("where the aliens land depends on the game, not the map", async () => {
    async function landing(seed: number) {
      await landGame();
      game.addExecution(new AlienInvasionExecution(true, seed));
      executeTicks(game, 3);
      return game
        .players()
        .find((p) => p.isAlien())!
        .spawnTile();
    }
    const a = await landing(1234);
    expect(a).toBeDefined();
    expect(await landing(1234)).toBe(a);
    expect(await landing(98765)).not.toBe(a);
  });
});
