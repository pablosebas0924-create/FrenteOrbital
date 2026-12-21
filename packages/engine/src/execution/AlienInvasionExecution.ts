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
import { AlienColonyExecution } from "./AlienColonyExecution";
import { AttackExecution } from "./AttackExecution";
import { structureExecution } from "./ConstructionExecution";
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
export const ALIEN_NAME = "Aliens";

/** The invasion lands this many ticks (min, max) after the game starts. */
const LANDING_WINDOW: [number, number] = [12 * 60 * 10, 22 * 60 * 10];
/** The aliens attack a neighbour this often. */
const ATTACK_TICKS = 30;
/** Share of their troops in each attack. */
const ATTACK_SHARE = 0.15;
/** Share of the troops they land with that never leaves home. */
const GARRISON_SHARE = 0.65;
/** A new alien ship launches this often while they hold land. */
const SHIP_TICKS = 600;
/**
 * Between the mothership showing up in the sky ("alien_incoming") and the
 * aliens touching down: the clients play the mothership crossing the sky
 * and beaming the pods down meanwhile.
 */
export const ALIEN_DESCENT_TICKS = 80;
/** The alien structures that go up at every landing site. */
const ALIEN_STRUCTURES = [UnitType.DefensePost, UnitType.SAMLauncher] as const;

/**
 * Frente Orbital — alien invasion. In some games (Config.alienInvasion:
 * chance and strength), halfway through, a mothership appears in the sky
 * ("alien_incoming", with its own alarm) and drops the aliens on several
 * random places of the map. They are a neutral faction from another world:
 * no flag, their own buildings (a defence spire and a beam tower at every
 * landing site, and the colony that grows there: AlienColonyExecution) and
 * no use for ours —
 * any human structure they capture is torn down. They attack every nation
 * around them and their flying saucers hunt ships, planes and structures.
 * Nobody can ally with them; shooting down a saucer pays a bounty
 * (UnitImpl). It ends when the aliens lose all their land, or when they
 * leave after a while (taking their saucers with them).
 */
export class AlienInvasionExecution implements Execution {
  private active = true;
  private mg: Game;
  private random: PseudoRandom;
  private landingTick = -1;
  private endTick = -1;
  private alien: Player | null = null;
  private lastShip = 0;
  /** Troops they keep back when they attack. */
  private garrison = 0;
  /** Where the pods come down (chosen when the mothership appears). */
  private sites: TileRef[] = [];
  private dropTick = -1;
  /** Ids of the structures the aliens built (the rest they tear down). */
  private own = new Set<number>();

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
      if (this.sites.length === 0) {
        if (ticks >= this.landingTick) this.approach(ticks);
      } else if (ticks >= this.dropTick) {
        this.land(ticks);
      }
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
    if (ticks % 10 === 0) this.tearDownCaptured();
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

  /** How many pods the mothership drops (2–6, more with strength). */
  private podCount(): number {
    return Math.min(6, Math.max(2, this.strength(3)));
  }

  /** The mothership appears: pick the landing sites and announce it. */
  private approach(ticks: number): void {
    const mg = this.mg;
    // Mountains and other impassable terrain can't be owned.
    const landable = (t: TileRef) => mg.isLand(t) && !mg.isImpassable(t);
    const spread = Math.floor(Math.min(mg.width(), mg.height()) / 6);
    const sites: TileRef[] = [];
    const want = this.podCount();
    for (let i = 0; i < 600 && sites.length < want; i++) {
      const t = mg.ref(
        this.random.nextInt(0, mg.width()),
        this.random.nextInt(0, mg.height()),
      );
      if (!landable(t)) continue;
      // Spread out over the map; late in the search, settle for less room.
      const room = i < 400 ? spread : Math.floor(spread / 3);
      if (sites.some((s) => mg.manhattanDist(s, t) < room)) continue;
      sites.push(t);
    }
    if (sites.length === 0) {
      this.active = false;
      return;
    }
    this.sites = sites;
    this.dropTick = this.landNow ? ticks : ticks + ALIEN_DESCENT_TICKS;
    // The label: in how many ticks they touch down (the clients' animation).
    frenteEvent(
      mg,
      "alien_incoming",
      null,
      null,
      sites[0],
      String(this.landNow ? 0 : ALIEN_DESCENT_TICKS),
      sites,
    );
    if (this.landNow) this.land(ticks);
  }

  private land(ticks: number): void {
    const mg = this.mg;
    const landable = (t: TileRef) => mg.isLand(t) && !mg.isImpassable(t);
    const site = this.sites[0];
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
    // Each pod takes a patch of land around it, whoever held it.
    const radius = this.strength(
      Math.max(5, Math.floor(Math.min(mg.width(), mg.height()) / 40)),
    );
    for (const pod of this.sites) {
      for (const t of mg.circleSearch(pod, radius, landable)) {
        alien.conquer(t);
      }
    }
    alien.setSpawnTile(site);
    // As many troops as the average nation, and then some.
    const others = mg.players().filter((p) => p !== alien && p.isAlive());
    const avg =
      others.length === 0
        ? 50_000
        : others.reduce((s, p) => s + p.troops(), 0) / others.length;
    alien.setTroops(this.strength(Math.floor(avg * 1.5) + 20_000));
    this.garrison = Math.floor(alien.troops() * GARRISON_SHARE);
    mg.addExecution(new PlayerExecution(alien));
    this.alien = alien;
    this.endTick = ticks + mg.config().alienInvasionTicks();
    this.tearDownCaptured();
    this.raiseStructures(radius);
    mg.addExecution(
      new AlienColonyExecution(alien, [...this.sites], this.seed + 7),
    );
    for (let i = 0; i < this.shipCount(); i++) this.launchShip(ticks);
    frenteEvent(
      mg,
      "alien_start",
      alien,
      null,
      site,
      String(this.sites.length),
      this.sites,
    );
  }

  /** Their own buildings at every landing site: a spire and a beam tower. */
  private raiseStructures(radius: number): void {
    const mg = this.mg;
    const alien = this.alien!;
    for (const pod of this.sites) {
      if (mg.owner(pod) !== alien) continue;
      const spots = [...mg.circleSearch(pod, Math.max(2, radius - 1))]
        .filter((t) => mg.owner(t) === alien)
        .sort((a, b) => mg.manhattanDist(pod, a) - mg.manhattanDist(pod, b));
      ALIEN_STRUCTURES.forEach((type, i) => {
        // Beside the colony's nest, which takes the pod's own spot.
        const tile =
          spots[
            i === 0
              ? Math.min(spots.length - 1, 260)
              : Math.min(Math.floor(spots.length * 0.6), 330)
          ];
        if (tile === undefined) return;
        const unit = alien.buildUnit(type, tile, {});
        this.own.add(unit.id());
        mg.addExecution(structureExecution(unit));
      });
    }
  }

  /** They have no use for our buildings: whatever they capture comes down. */
  private tearDownCaptured(): void {
    const alien = this.alien;
    if (alien === null) return;
    for (const u of alien.units()) {
      if (Structures.has(u.type()) && !this.own.has(u.id())) u.delete(false);
    }
  }

  private launchShip(ticks: number): void {
    const alien = this.alien!;
    // From one of the landing sites they still hold.
    const held = this.sites.filter((t) => this.mg.owner(t) === alien);
    const home =
      held.length > 0 ? this.random.randElement(held) : alien.spawnTile();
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
    // What the colonies need to hold their ground stays at home.
    const spare = alien.troops() - this.garrison;
    const troops = Math.min(
      Math.floor(spare),
      Math.floor(alien.troops() * ATTACK_SHARE),
    );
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
      garrison: this.garrison,
      sites: [...this.sites],
      dropTick: this.dropTick,
      own: [...this.own].sort((a, b) => a - b),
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
    this.garrison = s.garrison ?? 0;
    this.sites = s.sites ?? [];
    this.dropTick = s.dropTick ?? -1;
    this.own = new Set(s.own ?? []);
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
  garrison: zInt().optional(),
  sites: z.array(zInt()).optional(),
  dropTick: zInt().optional(),
  own: z.array(zInt()).optional(),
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
