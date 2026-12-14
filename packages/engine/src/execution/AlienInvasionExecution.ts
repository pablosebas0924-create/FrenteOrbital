import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  ColoredTeams,
  GameMode,
  PlayerInfo,
  PlayerType,
  Structures,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import {
  zInt,
  zPlayerRef,
  zRandom,
  zRef,
} from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Player, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import { AttackExecution } from "./AttackExecution";
import { PlayerExecution } from "./PlayerExecution";
import { flyToward, frenteEvent } from "./StrikeUtil";

/**
 * The aliens' player ID. Clients name it in their intents (attacking them,
 * an embargo, an emoji…), so it must pass the wire's ID check
 * (GAME_ID_REGEX: 8–10 letters or digits): "ALIENS" alone got every player
 * who attacked them kicked with invalid_message.
 */
export const ALIEN_ID = "ALIENS00";

/** The ID of the n-th alien faction in a game (1, 2, …): always valid. */
export function alienPlayerId(n: number): string {
  return n <= 1 ? ALIEN_ID : `ALIENS${String(n).padStart(2, "0")}`;
}
export const ALIEN_NAME = "Invasores";

/** The invasion lands this many ticks (min, max) after the game starts. */
const LANDING_WINDOW: [number, number] = [12 * 60 * 10, 22 * 60 * 10];
/** The aliens attack a neighbour this often. */
const ATTACK_TICKS = 30;
/** A new alien ship launches this often while they hold land. */
const SHIP_TICKS = 600;

/**
 * Frente Orbital — alien invasion. In some games (Config.alienInvasion:
 * chance and strength), halfway through, a neutral alien faction lands on
 * someone's territory, announced in the battle feed with its own alarm. It
 * attacks every nation around it and its flying saucers hunt ships, planes
 * and structures. Nobody can ally with it; shooting down a saucer pays a
 * bounty (UnitImpl). It ends when the aliens lose all their land, or when
 * they leave after a while (taking their saucers with them).
 */
export class AlienInvasionExecution implements Execution {
  private active = true;
  private mg: Game;
  private random: PseudoRandom;
  private landingTick = -1;
  private endTick = -1;
  private alien: Player | null = null;
  private lastShip = 0;

  /**
   * `landNow`: the invasion comes right away (tests). `seed` comes from the
   * game id (GameRunner): seeded from the map alone, every game on a map
   * would get (or miss) the invasion at the same minute and place.
   */
  constructor(
    private landNow = false,
    private seed = 0,
  ) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
    if (this.random !== undefined) return;
    this.random = new PseudoRandom(this.seed);
    if (this.landNow) {
      this.landingTick = ticks;
      return;
    }
    const config = mg.config().alienInvasion();
    if (!config.enabled || this.random.nextInt(0, 100) >= config.chance) {
      this.active = false;
      return;
    }
    this.landingTick =
      config.minute !== null
        ? ticks + config.minute * 600
        : ticks + this.random.nextInt(LANDING_WINDOW[0], LANDING_WINDOW[1]);
  }

  tick(ticks: number): void {
    if (this.alien === null) {
      if (ticks >= this.landingTick) this.land(ticks);
      return;
    }
    const alien = this.alien;
    if (!alien.isAlive()) {
      this.finish("defeated");
      return;
    }
    if (ticks >= this.endTick) {
      // They leave: their land is free again and their ships go home.
      for (const tile of [...alien.tiles()]) alien.relinquish(tile);
      this.finish("left");
      return;
    }
    if (ticks % ATTACK_TICKS === 0) this.attack();
    const maxShips = this.shipCount() + 2;
    if (
      ticks - this.lastShip >= SHIP_TICKS &&
      alien.units(UnitType.AlienShip).length < maxShips
    ) {
      this.launchShip(ticks);
    }
  }

  private strength(value: number): number {
    return Math.max(
      1,
      Math.floor((value * this.mg.config().alienInvasion().strength) / 100),
    );
  }

  private shipCount(): number {
    return this.strength(3);
  }

  private land(ticks: number): void {
    const mg = this.mg;
    // Mountains and other impassable terrain can't be owned.
    const landable = (t: TileRef) => mg.isLand(t) && !mg.isImpassable(t);
    // Land on someone's territory: it's an invasion.
    let site: TileRef | null = null;
    for (let i = 0; i < 300 && site === null; i++) {
      const t = mg.ref(
        this.random.nextInt(0, mg.width()),
        this.random.nextInt(0, mg.height()),
      );
      if (mg.isLand(t) && mg.owner(t).isPlayer()) site = t;
    }
    for (let i = 0; i < 300 && site === null; i++) {
      const t = mg.ref(
        this.random.nextInt(0, mg.width()),
        this.random.nextInt(0, mg.height()),
      );
      if (landable(t)) site = t;
    }
    if (site === null) {
      this.active = false;
      return;
    }
    let n = 1;
    while (mg.hasPlayer(alienPlayerId(n))) n++;
    const id = alienPlayerId(n);
    const info = new PlayerInfo(ALIEN_NAME, PlayerType.Nation, null, id);
    const team =
      mg.config().gameConfig().gameMode === GameMode.Team
        ? ColoredTeams.Bot
        : null;
    const alien = mg.addNation(info, team);
    alien.setAlien(true);
    const radius = this.strength(
      Math.max(8, Math.floor(Math.min(mg.width(), mg.height()) / 25)),
    );
    for (const t of mg.circleSearch(site, radius, landable)) {
      alien.conquer(t);
    }
    alien.setSpawnTile(site);
    // As many troops as the average nation, and then some.
    const others = mg.players().filter((p) => p !== alien && p.isAlive());
    const avg =
      others.length === 0
        ? 50_000
        : others.reduce((s, p) => s + p.troops(), 0) / others.length;
    alien.setTroops(this.strength(Math.floor(avg * 1.5) + 20_000));
    mg.addExecution(new PlayerExecution(alien));
    this.alien = alien;
    this.endTick = ticks + mg.config().alienInvasionTicks();
    for (let i = 0; i < this.shipCount(); i++) this.launchShip(ticks);
    frenteEvent(mg, "alien_start", alien, null, site, "alien");
  }

  private launchShip(ticks: number): void {
    const alien = this.alien!;
    const home = alien.spawnTile();
    if (home === undefined) return;
    this.lastShip = ticks;
    const ship = alien.buildUnit(UnitType.AlienShip, home, {});
    this.mg.addExecution(new AlienShipExecution(ship, home));
  }

  /** Throws a part of their troops at a random neighbour. */
  private attack(): void {
    const mg = this.mg;
    const alien = this.alien!;
    const neighbours = new Set<Player>();
    for (const t of alien.borderTiles()) {
      mg.forEachNeighbor(t, (n) => {
        const owner = mg.owner(n);
        if (owner.isPlayer() && owner !== alien) neighbours.add(owner);
      });
      if (neighbours.size >= 6) break;
    }
    const list = [...neighbours].sort((a, b) => a.smallID() - b.smallID());
    const troops = Math.floor(alien.troops() * 0.3);
    if (troops < 100) return;
    const target = list.length > 0 ? this.random.randElement(list) : null;
    mg.addExecution(new AttackExecution(troops, alien, target?.id() ?? null));
  }

  private finish(how: "defeated" | "left"): void {
    const alien = this.alien!;
    for (const ship of alien.units(UnitType.AlienShip)) ship.delete(false);
    frenteEvent(this.mg, "alien_end", alien, null, null, how);
    this.active = false;
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    const initialized = this.mg !== undefined;
    return AlienInvasionExecutionSnapshot.write({
      active: this.active,
      landNow: this.landNow,
      seed: this.seed,
      initialized,
      random: initialized ? w.random(this.random) : [0, 0, 0, 0],
      landingTick: this.landingTick,
      endTick: this.endTick,
      alien: this.alien === null ? null : w.player(this.alien),
      lastShip: this.lastShip,
    });
  }

  restoreSnapshot(s: AlienInvasionState, r: SnapshotReader): void {
    this.active = s.active;
    this.landNow = s.landNow ?? false;
    this.seed = s.seed ?? 0;
    if (s.initialized) {
      this.mg = r.game;
      this.random = r.random(s.random);
    }
    this.landingTick = s.landingTick;
    this.endTick = s.endTick;
    this.alien = s.alien === null ? null : r.player(s.alien);
    this.lastShip = s.lastShip;
  }
}

/** What alien ships hunt, most wanted first. */
const PREY: readonly UnitType[] = [
  UnitType.Fighter,
  UnitType.AircraftCarrier,
  UnitType.Warship,
  UnitType.CargoPlane,
  UnitType.TradeShip,
  UnitType.TransportShip,
];
const SHIP_SPEED = 3;
const HUNT_RANGE = 70;
const STRIKE_TICKS = 10;
/** A saucer looks around for better prey this often (it keeps its target in
 * between, unless the target is gone). */
const RESCAN_TICKS = 10;
/** What a saucer scans for: its prey, then any structure. */
const HUNTED: readonly UnitType[] = [...PREY, ...Structures.types];

/**
 * Frente Orbital — an alien flying saucer: hunts the nearest ship, plane or
 * structure of any nation, zaps it (damage, or levels off a structure) and
 * moves on. Fighters and carrier missiles can bring it down.
 */
export class AlienShipExecution implements Execution {
  private active = true;
  private mg: Game;
  private lastStrike = -1000;
  private target: Unit | null = null;
  private nextScan = 0;

  constructor(
    private ship: Unit,
    private home: TileRef,
  ) {}

  init(mg: Game, _ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    const ship = this.ship;
    if (!ship.isActive()) {
      this.active = false;
      return;
    }
    if (!ship.owner().isAlive()) {
      ship.delete(false);
      this.active = false;
      return;
    }
    const target = this.currentTarget(ticks);
    if (target === null) {
      flyToward(this.mg, ship, this.home, SHIP_SPEED);
      return;
    }
    const goal = target.tile();
    const d2 = this.mg.euclideanDistSquared(ship.tile(), goal);
    if (d2 > 9) {
      flyToward(this.mg, ship, goal, SHIP_SPEED);
      return;
    }
    if (ticks - this.lastStrike < STRIKE_TICKS) return;
    this.lastStrike = ticks;
    const alien = ship.owner();
    if (Structures.has(target.type())) {
      target.decreaseLevel(alien);
    } else if (target.hasHealth()) {
      target.modifyHealth(-350, alien);
    } else {
      target.delete(true, alien);
    }
  }

  /**
   * The prey being hunted: kept between scans (a full scan over a 70-tile
   * radius every tick, per saucer, is costly), looked for again every
   * RESCAN_TICKS or as soon as it is gone.
   */
  private currentTarget(ticks: number): Unit | null {
    const t = this.target;
    const lost = t === null || !t.isActive() || t.owner().isAlien();
    if (lost || ticks >= this.nextScan) {
      this.target = this.findTarget();
      this.nextScan = ticks + RESCAN_TICKS;
    }
    return this.target;
  }

  private findTarget(): Unit | null {
    const mg = this.mg;
    const ship = this.ship;
    let best: Unit | null = null;
    let bestScore = Infinity;
    for (const { unit, distSquared } of mg.nearbyUnits(
      ship.tile(),
      HUNT_RANGE,
      HUNTED,
    )) {
      if (!unit.isActive() || unit.owner().isAlien()) continue;
      // Units first (by priority), then structures; nearest within each.
      const priority = PREY.indexOf(unit.type());
      const score =
        (priority === -1 ? PREY.length : priority) * 1e7 + distSquared;
      if (score < bestScore) {
        best = unit;
        bestScore = score;
      }
    }
    return best;
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return AlienShipExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      ship: w.unit(this.ship),
      home: this.home,
      lastStrike: this.lastStrike,
      target: w.unitOrNull(this.target),
      nextScan: this.nextScan,
    });
  }

  restoreSnapshot(s: AlienShipState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.ship = r.unit(s.ship);
    this.home = s.home;
    this.lastStrike = s.lastStrike;
    this.target = r.unitOrNull(s.target ?? null);
    this.nextScan = s.nextScan ?? 0;
  }
}

const AlienInvasionStateSchema = z.object({
  active: z.boolean(),
  // Only read before init (once initialized, `random` carries the state).
  landNow: z.boolean().optional(),
  seed: zInt().optional(),
  initialized: z.boolean(),
  random: zRandom(),
  landingTick: zInt(),
  endTick: zInt(),
  alien: zPlayerRef().nullable(),
  lastShip: zInt(),
});
type AlienInvasionState = z.infer<typeof AlienInvasionStateSchema>;

export const AlienInvasionExecutionSnapshot = execSnapshotType({
  name: "AlienInvasion",
  version: 1,
  schema: AlienInvasionStateSchema,
  cls: () => AlienInvasionExecution,
});

const AlienShipStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  ship: zRef(),
  home: zInt(),
  lastStrike: zInt(),
  target: zRef().nullable().optional(),
  nextScan: zInt().optional(),
});
type AlienShipState = z.infer<typeof AlienShipStateSchema>;

export const AlienShipExecutionSnapshot = execSnapshotType({
  name: "AlienShip",
  version: 1,
  schema: AlienShipStateSchema,
  cls: () => AlienShipExecution,
});
