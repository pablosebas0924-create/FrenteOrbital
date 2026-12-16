import { planetOf } from "@openfront/engine-api/game/FrenteMaps";
import {
  GameMapType,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import {
  FrenteEventUpdate,
  GameUpdate,
  GameUpdateType,
} from "@openfront/engine-api/game/GameUpdates";
import { planetRules } from "@openfront/engine-lib/configuration/PlanetRules";
import { EngineConfig } from "@openfront/engine/configuration/EngineConfig";
import {
  METEOR_WARNING_TICKS,
  PLANET_PHENOMENA,
  RandomEventsExecution,
} from "@openfront/engine/execution/RandomEventsExecution";
import { Game, Player } from "@openfront/engine/game/Game";
import { describe, expect, test } from "vitest";
import { setup } from "./util/Setup";
import { constructionExecution, executeTicks } from "./util/utils";

// The real EngineConfig, not TestConfig: these rules live in its formulas.
async function planetGame(map: GameMapType): Promise<{
  game: Game;
  me: Player;
  kinds: FrenteEventUpdate[];
}> {
  const game = await setup(
    "big_plains",
    { instantBuild: true, gameMap: map },
    [new PlayerInfo("me", PlayerType.Human, null, "me")],
    undefined,
    EngineConfig,
  );
  const me = game.player("me");
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) {
      const t = game.ref(x, y);
      if (game.isLand(t) && !game.hasOwner(t)) me.conquer(t);
    }
  }
  const kinds: FrenteEventUpdate[] = [];
  const add = game.addUpdate.bind(game);
  game.addUpdate = (u: GameUpdate) => {
    if (u.type === GameUpdateType.FrenteEvent) {
      kinds.push(u as FrenteEventUpdate);
    }
    add(u);
  };
  return { game, me, kinds };
}

function events(game: Game): RandomEventsExecution {
  const exec = new RandomEventsExecution(7);
  game.addExecution(exec);
  executeTicks(game, 1);
  return exec;
}

describe("Frente Orbital — the Moon and Mars", () => {
  test("each map is on its own world", () => {
    expect(planetOf(GameMapType.LunaFrente)).toBe("moon");
    expect(planetOf(GameMapType.MarteFrente)).toBe("mars");
    expect(planetOf(GameMapType.World)).toBe("earth");
    expect(planetRules(GameMapType.World).goldPercent).toBe(100);
  });

  test("low gravity: planes and missiles fly faster", async () => {
    const earth = (await planetGame(GameMapType.World)).game.config();
    const moon = (await planetGame(GameMapType.LunaFrente)).game.config();
    const mars = (await planetGame(GameMapType.MarteFrente)).game.config();
    expect(moon.fighterSpeed()).toBeGreaterThan(earth.fighterSpeed());
    expect(mars.cargoPlaneSpeed()).toBeGreaterThan(earth.cargoPlaneSpeed());
    expect(moon.nukeSpeed(UnitType.AtomBomb)).toBeGreaterThan(
      mars.nukeSpeed(UnitType.AtomBomb),
    );
    expect(mars.nukeSpeed(UnitType.AtomBomb)).toBeGreaterThan(
      earth.nukeSpeed(UnitType.AtomBomb),
    );
  });

  test("bases under domes: fewer troops, bigger cities, more gold", async () => {
    const earth = await planetGame(GameMapType.World);
    const moon = await planetGame(GameMapType.LunaFrente);
    const ec = earth.game.config();
    const mc = moon.game.config();
    expect(moon.me.numTilesOwned()).toBe(earth.me.numTilesOwned());
    expect(mc.maxTroops(moon.me)).toBeLessThan(ec.maxTroops(earth.me));
    expect(mc.cityTroopIncrease()).toBeGreaterThan(ec.cityTroopIncrease());
    expect(mc.goldAdditionRate(moon.me)).toBeGreaterThan(
      ec.goldAdditionRate(earth.me),
    );
  });

  test("the Moon has no weather: meteors, moonquakes and crises", async () => {
    const { game, kinds } = await planetGame(GameMapType.LunaFrente);
    const exec = events(game);
    for (let i = 0; i < 8; i++) {
      exec.startPhenomenon(game.ticks(), "common");
      exec.startPhenomenon(game.ticks(), "rare");
    }
    const started = new Set(kinds.map((e) => e.kind));
    expect(started.has("storm_start")).toBe(false);
    expect(started.has("hurricane_start")).toBe(false);
    expect(started.has("meteor_warning")).toBe(true);
    expect(game.frenteWeather()!.storms).toHaveLength(0);
    for (const r of ["common", "uncommon", "rare", "very_rare"] as const) {
      expect(PLANET_PHENOMENA.moon[r]).not.toContain("storm");
    }
  });

  test("a meteor is spotted first, then destroys what it hits", async () => {
    const { game, me, kinds } = await planetGame(GameMapType.LunaFrente);
    const exec = events(game);
    me.addGold(100_000_000n);
    constructionExecution(game, me, 20, 20, UnitType.City);
    const city = me.units(UnitType.City)[0];
    me.addTroops(50_000);
    const troops = me.troops();
    const hit = exec.impact(city.tile(), 10);
    expect(hit).toBeGreaterThan(0);
    expect(city.isActive()).toBe(false);
    expect(me.troops()).toBeLessThan(troops);
    expect(kinds.some((e) => e.kind === "meteor")).toBe(true);

    // Announced ones hit after the warning.
    const before = kinds.length;
    exec.startPhenomenon(game.ticks(), "common", "meteor");
    const warned = kinds.slice(before);
    expect(warned.map((e) => e.kind)).toEqual(["meteor_warning"]);
    executeTicks(game, METEOR_WARNING_TICKS + 2);
    expect(kinds.slice(before).filter((e) => e.kind === "meteor")).toHaveLength(
      1,
    );
  });

  test("Mars: dust storms form over land and slow its conquest", async () => {
    const { game, kinds } = await planetGame(GameMapType.MarteFrente);
    const exec = events(game);
    const weather = game.frenteWeather()!;
    expect(weather.dustStorms).toBe(true);
    exec.startPhenomenon(game.ticks(), "common", "dust_storm");
    expect(kinds[kinds.length - 1].kind).toBe("storm_start");
    const s = weather.storms[0];
    const center = game.ref(s.x, s.y);
    expect(game.isLand(center)).toBe(true);
    expect(weather.slowsExpansion(center)).toBe(true);

    // On Earth a storm doesn't slow the land.
    const earth = await planetGame(GameMapType.World);
    events(earth.game);
    const w2 = earth.game.frenteWeather()!;
    expect(w2.dustStorms).toBe(false);
    w2.storms.push({ ...s });
    expect(w2.slowsExpansion(center)).toBe(false);
  });
});
