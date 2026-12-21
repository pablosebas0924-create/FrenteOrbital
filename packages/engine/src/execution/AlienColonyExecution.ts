import type { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  AlienStructures,
  TerrainType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import type { AlienStructureType } from "@openfront/engine-lib/configuration/AlienRules";
import {
  ALIEN_STRUCTURES,
  ALIENS,
  alienStructureCost,
  alienTowerRange,
  colonyPlan,
  isAlienStructure,
} from "@openfront/engine-lib/configuration/AlienRules";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import {
  zInt,
  zPlayerRef,
  zRandom,
} from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import type { Execution, Game, Player, Unit } from "../game/Game";
import { isUnit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import { AlienShipExecution } from "./AlienInvasionExecution";
import { damageUnit, frenteEvent, isEnemyOf, spawnBlastFx } from "./StrikeUtil";

/** What a colony puts up next, when several are missing: first come first. */
const BUILD_ORDER = [
  UnitType.AlienExtractor,
  UnitType.AlienTower,
  UnitType.AlienIncubator,
  UnitType.AlienShieldGenerator,
  UnitType.AlienBeacon,
] as const;

/** What a defence tower shoots at, most wanted first. */
const TOWER_TARGETS: readonly UnitType[] = [
  UnitType.Fighter,
  UnitType.Warship,
  UnitType.AircraftCarrier,
  UnitType.TransportShip,
  UnitType.CargoPlane,
  UnitType.TradeShip,
];

/**
 * Frente Orbital — the aliens' colonies. Around every nest a colony grows on
 * its own: extractors for gold, towers against ships and planes, incubators
 * for saucers and troops, a shield generator, and a beacon that founds the
 * next colony elsewhere. Everything is paid with the gold they dig up, has
 * health and levels (AlienRules), and is lost with the ground under it. A
 * colony whose nest falls builds nothing more and withers.
 */
export class AlienColonyExecution implements Execution {
  private active = true;
  private mg: Game;
  private random: PseudoRandom;
  /** When each beacon began to call, by unit id. */
  private calls = new Map<number, number>();

  constructor(
    private alien: Player,
    /** Where the pods came down: each gets a nest. */
    private sites: TileRef[],
    private seed: number,
  ) {}

  init(mg: Game, _ticks: number): void {
    this.mg = mg;
    this.random ??= new PseudoRandom(this.seed);
    for (const site of this.sites) {
      if (mg.owner(site) !== this.alien) continue;
      this.alien.addGold(BigInt(ALIENS.startingGold));
      this.raise(UnitType.AlienNest, site, true);
    }
    this.sites = [];
  }

  tick(ticks: number): void {
    if (!this.alien.isAlive()) {
      this.active = false;
      return;
    }
    if (ticks % 10 === 0) this.live();
    for (const tower of this.alien.units(UnitType.AlienTower)) {
      if ((ticks + tower.id()) % ALIENS.towerCooldown === 0) this.shoot(tower);
    }
    for (const u of this.alien.units(UnitType.AlienIncubator)) {
      const every = Math.floor(ALIENS.hatchTicks / u.level());
      if ((ticks + u.id() * 7) % every === 0) this.hatch(u);
    }
    if (ticks % 10 === 0) this.call(ticks);
    if (ticks % ALIENS.buildTicks === 0) {
      for (const nest of this.alien.units(UnitType.AlienNest)) this.grow(nest);
    }
  }

  /** Once a second: income, and slow healing (or withering). */
  private live(): void {
    let gold = 0;
    for (const u of this.alien.units(AlienStructures.types)) {
      if (u.type() === UnitType.AlienNest) {
        gold += ALIENS.nestIncome * u.level();
      } else if (u.type() === UnitType.AlienExtractor) {
        gold += this.yieldAt(u.tile()) * u.level();
      }
      const share = Math.max(1, Math.floor(u.maxHealth() / 200));
      if (u.type() === UnitType.AlienNest || this.nestOf(u.tile()) !== null) {
        u.modifyHealth(share);
      } else {
        u.modifyHealth(-share * 3);
      }
    }
    if (gold > 0) this.alien.addGold(BigInt(gold));
  }

  /** Gold a second a level-1 extractor digs up here. */
  private yieldAt(tile: TileRef): number {
    const terrain = this.mg.terrainType(tile);
    const percent =
      terrain === TerrainType.Mountain
        ? ALIENS.mountainPercent
        : terrain === TerrainType.Highland
          ? ALIENS.highlandPercent
          : 100;
    return Math.floor((ALIENS.extractorIncome * percent) / 100);
  }

  /** The nearest nest whose colony reaches a tile. */
  private nestOf(tile: TileRef): Unit | null {
    let best: Unit | null = null;
    // A little beyond where they build, so nothing sits on the edge.
    const reach = ALIENS.colonyRadius + 6;
    let near = reach * reach + 1;
    for (const nest of this.alien.units(UnitType.AlienNest)) {
      const d = this.mg.euclideanDistSquared(nest.tile(), tile);
      if (d < near) {
        near = d;
        best = nest;
      }
    }
    return best;
  }

  /** One decision of a colony: build what it lacks, or raise something. */
  private grow(nest: Unit): void {
    const colony = this.alien
      .units(AlienStructures.types)
      .filter((u) => u !== nest && this.nestOf(u.tile()) === nest);
    const plan = colonyPlan(nest.level());
    let next: (typeof BUILD_ORDER)[number] | null = null;
    let least = Infinity;
    for (const type of BUILD_ORDER) {
      if (type === UnitType.AlienBeacon && !this.mayExpand()) continue;
      const have = colony.filter((u) => u.type() === type).length;
      if (have >= plan[type]) continue;
      const share = have / plan[type];
      if (share < least) {
        least = share;
        next = type;
      }
    }
    if (next !== null) {
      if (this.alien.gold() < alienStructureCost(next, 1)) return;
      const tile = this.placeFor(next, nest);
      if (tile !== null) {
        this.raise(next, tile);
        return;
      }
    }
    // The nest first: it decides how big the colony gets.
    if (this.levelUp(nest)) return;
    const low = colony
      .filter((u) => u.type() !== UnitType.AlienBeacon)
      .sort((a, b) => a.level() - b.level() || a.id() - b.id());
    for (const u of low) if (this.levelUp(u)) return;
  }

  private mayExpand(): boolean {
    const nests = this.alien.units(UnitType.AlienNest).length;
    const calls = this.alien.units(UnitType.AlienBeacon).length;
    return nests + calls < ALIENS.maxNests;
  }

  private levelUp(u: Unit): boolean {
    const type = u.type();
    if (!isAlienStructure(type)) return false;
    if (u.level() >= ALIEN_STRUCTURES[type].maxLevel) return false;
    const cost = alienStructureCost(type, u.level() + 1);
    if (this.alien.gold() < cost) return false;
    this.alien.removeGold(cost);
    u.increaseLevel();
    // What it grew is healthy.
    u.modifyHealth(Math.floor(u.maxHealth() / 3));
    return true;
  }

  private raise(type: AlienStructureType, tile: TileRef, free = false): Unit {
    return this.alien.buildUnit(type, tile, {}, free);
  }

  /** The best of a few random spots around the nest. */
  private placeFor(type: AlienStructureType, nest: Unit): TileRef | null {
    const mg = this.mg;
    const cx = mg.x(nest.tile());
    const cy = mg.y(nest.tile());
    const r = ALIENS.colonyRadius;
    let best: TileRef | null = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 40; i++) {
      const x = cx + this.random.nextInt(-r, r + 1);
      const y = cy + this.random.nextInt(-r, r + 1);
      if (!mg.isValidCoord(x, y)) continue;
      const tile = mg.ref(x, y);
      if (mg.owner(tile) !== this.alien || mg.isImpassable(tile)) continue;
      const d2 = mg.euclideanDistSquared(nest.tile(), tile);
      if (d2 > r * r || this.crowded(tile)) continue;
      const far = Math.sqrt(d2) / r;
      let score = this.random.nextInt(0, 30) / 100;
      switch (type) {
        case UnitType.AlienExtractor:
          score += this.yieldAt(tile) / ALIENS.extractorIncome;
          break;
        // Towers and beacons outside, what they guard close to the nest.
        case UnitType.AlienTower:
        case UnitType.AlienBeacon:
          score += far;
          break;
        default:
          score += 1 - far;
      }
      if (score > bestScore) {
        bestScore = score;
        best = tile;
      }
    }
    return best;
  }

  private crowded(tile: TileRef): boolean {
    return this.mg.anyUnitNearby(
      tile,
      ALIENS.spacing,
      [...AlienStructures.types, UnitType.DefensePost, UnitType.SAMLauncher],
      () => true,
    );
  }

  private shoot(tower: Unit): void {
    const mg = this.mg;
    const range = alienTowerRange(tower.level());
    let best: Unit | null = null;
    let bestScore = Infinity;
    for (const { unit, distSquared } of mg.nearbyUnits(
      tower.tile(),
      range,
      TOWER_TARGETS,
      ({ unit }) => isUnit(unit) && isEnemyOf(this.alien, unit.owner()),
    )) {
      if (!unit.isActive() || distSquared > range * range) continue;
      const score = TOWER_TARGETS.indexOf(unit.type()) * 1e6 + distSquared;
      if (score < bestScore) {
        best = unit;
        bestScore = score;
      }
    }
    // The clients draw its beam to the target it names.
    if (tower.targetUnit() !== (best ?? undefined)) {
      tower.setTargetUnit(best ?? undefined);
      tower.touch();
    }
    if (best === null) return;
    const { base, step } = ALIENS.towerDamage;
    const at = best.tile();
    damageUnit(best, base + step * (tower.level() - 1), this.alien);
    spawnBlastFx(mg, this.alien, [at], 1, mg.ticks() + tower.id());
  }

  /** A saucer (up to what the incubators keep) and fresh troops. */
  private hatch(incubator: Unit): void {
    const alien = this.alien;
    alien.addTroops(ALIENS.hatchTroops * incubator.level());
    let room = 3;
    for (const u of alien.units(UnitType.AlienIncubator)) {
      room += ALIENS.hatchShips * u.level();
    }
    if (alien.units(UnitType.AlienShip).length >= room) return;
    const home = incubator.tile();
    const ship = alien.buildUnit(UnitType.AlienShip, home, {});
    this.mg.addExecution(new AlienShipExecution(ship, home));
  }

  /** Beacons that have called long enough bring down a new colony. */
  private call(ticks: number): void {
    for (const beacon of this.alien.units(UnitType.AlienBeacon)) {
      const need = Math.floor(
        ALIENS.beaconTicks / (1 + (beacon.level() - 1) / 2),
      );
      const since = this.calls.get(beacon.id());
      if (since === undefined) this.calls.set(beacon.id(), ticks);
      if (since === undefined || ticks - since < need) continue;
      const tile = this.siteFor(beacon.tile());
      if (tile === null) continue;
      const mg = this.mg;
      for (const t of mg.circleSearch(
        tile,
        ALIENS.beaconPatch,
        (t) => mg.isLand(t) && !mg.isImpassable(t),
      )) {
        if (mg.owner(t) !== this.alien) this.alien.conquer(t);
      }
      this.raise(UnitType.AlienNest, tile, true);
      this.calls.delete(beacon.id());
      beacon.delete(false);
      frenteEvent(mg, "alien_expand", this.alien, null, tile, null, [tile]);
    }
  }

  private siteFor(from: TileRef): TileRef | null {
    const mg = this.mg;
    const { min, max } = ALIENS.beaconReach;
    for (let i = 0; i < 60; i++) {
      const x = mg.x(from) + this.random.nextInt(-max, max + 1);
      const y = mg.y(from) + this.random.nextInt(-max, max + 1);
      if (!mg.isValidCoord(x, y)) continue;
      const tile = mg.ref(x, y);
      if (!mg.isLand(tile) || mg.isImpassable(tile)) continue;
      if (mg.euclideanDistSquared(from, tile) < min * min) continue;
      const nests = this.alien.units(UnitType.AlienNest);
      if (
        nests.some((n) => mg.euclideanDistSquared(n.tile(), tile) < min * min)
      ) {
        continue;
      }
      return tile;
    }
    return null;
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    const initialized = this.mg !== undefined;
    return AlienColonyExecutionSnapshot.write({
      active: this.active,
      alien: w.player(this.alien),
      sites: [...this.sites],
      seed: this.seed,
      random: initialized ? w.random(this.random) : null,
      calls: [...this.calls].sort((a, b) => a[0] - b[0]),
    });
  }

  restoreSnapshot(s: AlienColonyState, r: SnapshotReader): void {
    this.active = s.active;
    this.alien = r.player(s.alien);
    this.sites = s.sites;
    this.seed = s.seed;
    this.calls = new Map(s.calls as [number, number][]);
    if (s.random !== null) {
      this.mg = r.game;
      this.random = r.random(s.random);
    }
  }
}

const AlienColonyStateSchema = z.object({
  active: z.boolean(),
  alien: zPlayerRef(),
  sites: z.array(zInt()),
  seed: zInt(),
  // Null before init.
  random: zRandom().nullable(),
  calls: z.array(z.array(zInt())),
});
type AlienColonyState = z.infer<typeof AlienColonyStateSchema>;

export const AlienColonyExecutionSnapshot = execSnapshotType({
  name: "AlienColony",
  version: 1,
  schema: AlienColonyStateSchema,
  cls: () => AlienColonyExecution,
});
