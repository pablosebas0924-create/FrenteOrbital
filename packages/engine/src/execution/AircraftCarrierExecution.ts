import { TileRef } from "@openfront/engine-api/game/GameMap";
import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import {
  zInt,
  zPlayerRef,
  zRandom,
  zRef,
  zTile,
} from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { stormHoldsBack } from "../game/FrenteWeather";
import { Execution, Game, isUnit, Player, Unit } from "../game/Game";
import { warnIfNoWater } from "../game/ShipSpawn";
import { WaterPathFinder } from "../pathfinding/PathFinder";
import { PathStatus } from "../pathfinding/types";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import {
  restoreWaterPathFinder,
  WaterPathFinderSchema,
  waterPathFinderState,
} from "../snapshot/PathfinderSnapshots";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import { ShellExecution } from "./ShellExecution";
import { damageUnit, isEnemyOf, spawnBlastFx } from "./StrikeUtil";

/** Ships the carrier's flak engages. */
const SHIP_TARGETS: readonly UnitType[] = [
  UnitType.TransportShip,
  UnitType.Warship,
  UnitType.AircraftCarrier,
];
/** Health fraction below which the carrier sails to a port. */
const REPAIR_BELOW = 0.5;
/** Within this many tiles of a port the carrier counts as docked. */
const DOCK_DISTANCE = 4;

/**
 * Frente Orbital — Portaaviones.
 *
 * Up to two per player. Leaves the nearest port, sails to the point it was
 * deployed at and holds there; its owner can send it to another point,
 * where it holds again. Its flak shells enemy ships that come close
 * and its missiles hit enemy fighters. It is a home for fighters. When badly
 * damaged it sails to the nearest own port, repairs, then returns to its
 * post.
 */
export class AircraftCarrierExecution implements Execution {
  private active = true;
  private mg: Game;
  private random: PseudoRandom;
  private pathfinder: WaterPathFinder;
  private carrier: Unit | null = null;
  private repairPort: Unit | null = null;
  private lastFlak = -1000;
  private lastMissile = -1000;

  constructor(
    private player: Player,
    private holdTile: TileRef,
  ) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
    this.pathfinder ??= new WaterPathFinder(mg);
    this.random ??= new PseudoRandom(ticks + this.holdTile);
    if (!mg.isValidRef(this.holdTile)) {
      this.active = false;
    }
  }

  tick(ticks: number): void {
    if (this.carrier === null) {
      const spawn = this.player.canBuild(
        UnitType.AircraftCarrier,
        this.holdTile,
      );
      if (spawn === false) {
        warnIfNoWater(
          this.mg,
          this.player,
          UnitType.AircraftCarrier,
          this.holdTile,
        );
        this.active = false;
        return;
      }
      this.carrier = this.player.buildUnit(UnitType.AircraftCarrier, spawn, {
        targetTile: this.holdTile,
      });
      return;
    }
    const carrier = this.carrier;
    if (!carrier.isActive()) {
      this.active = false;
      return;
    }
    // Sent elsewhere by its owner (MoveWarshipExecution): that's the new
    // post. Its fighters orbit the carrier, so they follow.
    const ordered = carrier.targetTile();
    if (ordered !== undefined && ordered !== this.holdTile) {
      this.holdTile = ordered;
    }

    this.defend(ticks);

    const config = this.mg.config();
    const maxHealth = config.unitInfo(UnitType.AircraftCarrier).maxHealth ?? 1;
    if (
      this.repairPort === null &&
      carrier.health() < maxHealth * REPAIR_BELOW
    ) {
      this.repairPort = this.nearestPort();
    }
    if (this.repairPort !== null) {
      const port = this.repairPort;
      if (!port.isActive() || port.owner() !== this.player) {
        this.repairPort = this.nearestPort();
        return;
      }
      if (this.mg.manhattanDist(carrier.tile(), port.tile()) <= DOCK_DISTANCE) {
        carrier.modifyHealth(config.dockedRepairPerTick() * 2);
        if (carrier.health() >= maxHealth) {
          this.repairPort = null;
        }
        return;
      }
      if (!this.sail(port.tile())) {
        this.repairPort = null;
      }
      return;
    }

    if (carrier.tile() !== this.holdTile && !this.sail(this.holdTile)) {
      // Unreachable post (e.g. land rose there): hold where we are.
      this.holdTile = carrier.tile();
      carrier.setTargetTile(this.holdTile);
    }
  }

  /** One step toward `goal`; false when it can't be reached. */
  private sail(goal: TileRef): boolean {
    const carrier = this.carrier!;
    // Frente Orbital: half speed inside a storm.
    if (
      stormHoldsBack(this.mg.frenteWeather(), carrier.tile(), this.mg.ticks())
    ) {
      return true;
    }
    const result = this.pathfinder.next(carrier.tile(), goal);
    switch (result.status) {
      case PathStatus.COMPLETE:
      case PathStatus.NEXT:
        carrier.move(result.node);
        return true;
      case PathStatus.NOT_FOUND:
        return false;
    }
    return true;
  }

  private nearestPort(): Unit | null {
    const carrier = this.carrier!;
    const comp = this.mg.getWaterComponent(carrier.tile());
    if (comp === null) return null;
    let best: Unit | null = null;
    let bestDist = Infinity;
    for (const port of this.player.units(UnitType.Port)) {
      if (!port.isActive() || port.isUnderConstruction()) continue;
      if (!this.mg.hasWaterComponent(port.tile(), comp)) continue;
      const d = this.mg.euclideanDistSquared(carrier.tile(), port.tile());
      if (d < bestDist) {
        best = port;
        bestDist = d;
      }
    }
    return best;
  }

  private defend(ticks: number): void {
    const mg = this.mg;
    const config = mg.config();
    const carrier = this.carrier!;
    if (ticks - this.lastMissile >= config.carrierShotCooldown()) {
      const jet = this.nearestEnemy(
        [UnitType.Fighter, UnitType.AlienShip],
        config.carrierMissileRange(),
      );
      if (jet !== null) {
        this.lastMissile = ticks;
        damageUnit(jet, this.random.nextInt(450, 651), this.player);
        spawnBlastFx(mg, this.player, [jet.tile()], 1, ticks + carrier.id());
      }
    }
    if (ticks - this.lastFlak >= config.carrierShotCooldown()) {
      const ship = this.nearestEnemy(SHIP_TARGETS, config.carrierFlakRange());
      if (ship !== null) {
        this.lastFlak = ticks;
        mg.addExecution(
          new ShellExecution(carrier.tile(), this.player, carrier, ship),
        );
      }
    }
  }

  private nearestEnemy(types: readonly UnitType[], range: number): Unit | null {
    const carrier = this.carrier!;
    const found = this.mg.nearbyUnits(
      carrier.tile(),
      range,
      types,
      ({ unit }) =>
        isUnit(unit) &&
        unit !== carrier &&
        isEnemyOf(this.player, unit.owner()),
    );
    let best: Unit | null = null;
    let bestDist = Infinity;
    for (const { unit, distSquared } of found) {
      if (distSquared < bestDist) {
        best = unit;
        bestDist = distSquared;
      }
    }
    return best;
  }

  owner(): Player {
    return this.player;
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    const initialized = this.mg !== undefined;
    return AircraftCarrierExecutionSnapshot.write({
      active: this.active,
      init: initialized
        ? {
            random: w.random(this.random),
            pathfinder: waterPathFinderState(this.pathfinder),
          }
        : null,
      player: w.player(this.player),
      holdTile: this.holdTile,
      carrier: w.unitOrNull(this.carrier),
      repairPort: w.unitOrNull(this.repairPort),
      lastFlak: this.lastFlak,
      lastMissile: this.lastMissile,
    });
  }

  restoreSnapshot(s: AircraftCarrierState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.init !== null) {
      this.mg = r.game;
      this.random = r.random(s.init.random);
      this.pathfinder = restoreWaterPathFinder(r.game, s.init.pathfinder);
    }
    this.player = r.player(s.player);
    this.holdTile = s.holdTile;
    this.carrier = r.unitOrNull(s.carrier);
    this.repairPort = r.unitOrNull(s.repairPort);
    this.lastFlak = s.lastFlak;
    this.lastMissile = s.lastMissile;
  }
}

const AircraftCarrierStateSchema = z.object({
  active: z.boolean(),
  // Set by init.
  init: z
    .object({ random: zRandom(), pathfinder: WaterPathFinderSchema })
    .nullable(),
  player: zPlayerRef(),
  holdTile: zTile(),
  carrier: zRef().nullable(),
  repairPort: zRef().nullable(),
  lastFlak: zInt(),
  lastMissile: zInt(),
});
type AircraftCarrierState = z.infer<typeof AircraftCarrierStateSchema>;

export const AircraftCarrierExecutionSnapshot = execSnapshotType({
  name: "AircraftCarrier",
  version: 1,
  schema: AircraftCarrierStateSchema,
  cls: () => AircraftCarrierExecution,
});
