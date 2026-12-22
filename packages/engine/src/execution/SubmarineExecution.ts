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
import { isEnemyOf } from "./StrikeUtil";

/** Ships a submarine's torpedoes go after. */
const TORPEDO_TARGETS: readonly UnitType[] = [
  UnitType.Warship,
  UnitType.AircraftCarrier,
  UnitType.TransportShip,
  UnitType.TradeShip,
  UnitType.Submarine,
];
/** Units that spot a submerged submarine nearby (SAMs carry the radar). */
const SPOTTERS: readonly UnitType[] = [
  UnitType.Warship,
  UnitType.AircraftCarrier,
  UnitType.SAMLauncher,
];

/**
 * Whether a submarine can be seen by an enemy `distSquared` tiles² away
 * from one of that enemy's ships: when it is surfaced (just launched, just
 * fired) or within the spotting range. Shared with the warships' targeting.
 */
export function submarineSpotted(
  mg: Game,
  sub: Unit,
  distSquared: number,
): boolean {
  const range = mg.config().submarineSpotRange();
  return sub.reachedTarget() || distSquared <= range * range;
}

/**
 * Whether `viewer` can see `sub`: its own, surfaced, or near one of the
 * viewer's warships, carriers or SAM radars. (The client applies the same
 * rule to decide what to draw.)
 */
export function submarineVisibleTo(
  mg: Game,
  sub: Unit,
  viewer: Player,
): boolean {
  if (sub.owner() === viewer || sub.reachedTarget()) return true;
  return mg.anyUnitNearby(
    sub.tile(),
    mg.config().submarineSpotRange(),
    SPOTTERS,
    (u) => u.owner() === viewer,
  );
}

/**
 * Frente Orbital — Submarino.
 *
 * Bought at a port (the one nearest the click), up to two per player. It
 * sails out surfaced for a few seconds, then dives: submerged, only its
 * owner sees it, until it comes close to an enemy warship, carrier or SAM
 * radar, or fires (which brings it up for a moment). Its owner can send it
 * anywhere at sea (MoveWarshipExecution); there it patrols. It torpedoes
 * enemy ships in range, and it is the only launcher for MIRVs (see
 * PlayerImpl.nukeSpawn), reloading like a missile silo.
 */
export class SubmarineExecution implements Execution {
  private active = true;
  private mg: Game;
  private random: PseudoRandom;
  private pathfinder: WaterPathFinder;
  private sub: Unit | null = null;
  /** Surfaced until this tick (launch, shots). */
  private surfacedUntil = 0;
  private lastShot = -1000;
  /** Where it patrols around (the destination its owner gave it). */
  private patrolCenter: TileRef;
  private wanderTo: TileRef | null = null;

  constructor(
    private player: Player,
    private destination: TileRef,
  ) {
    this.patrolCenter = destination;
  }

  init(mg: Game, ticks: number): void {
    this.mg = mg;
    this.pathfinder ??= new WaterPathFinder(mg);
    this.random ??= new PseudoRandom(ticks + this.destination);
    if (!mg.isValidRef(this.destination)) this.active = false;
  }

  tick(ticks: number): void {
    const mg = this.mg;
    const config = mg.config();
    if (this.sub === null) {
      const spawn = this.player.canBuild(UnitType.Submarine, this.destination);
      if (spawn === false) {
        warnIfNoWater(mg, this.player, UnitType.Submarine, this.destination);
        this.active = false;
        return;
      }
      this.sub = this.player.buildUnit(UnitType.Submarine, spawn, {
        targetTile: this.destination,
      });
      this.surface(ticks);
      return;
    }
    const sub = this.sub;
    if (!sub.isActive()) {
      this.active = false;
      return;
    }

    // A MIRV just left the tubes: it shows itself, then reloads.
    if (sub.isInCooldown()) {
      const launched = sub.missileTimerQueue()[0];
      if (launched !== undefined && ticks - launched < 2) {
        this.surface(ticks);
      }
      if (launched !== undefined && ticks - launched >= config.SiloCooldown()) {
        sub.reloadMissile();
      }
    }
    if (sub.reachedTarget() && ticks >= this.surfacedUntil) {
      sub.setReachedTarget(false);
    }

    this.torpedo(ticks);

    const ordered = sub.targetTile();
    if (ordered !== undefined && ordered !== this.patrolCenter) {
      this.patrolCenter = ordered;
      this.wanderTo = null;
    }
    const goal = this.wanderTo ?? this.patrolCenter;
    if (sub.tile() === goal || !this.sail(goal)) {
      // Patrol: wander to a random spot of water near the centre.
      this.wanderTo = this.randomWaterNear(this.patrolCenter, 10);
    }
  }

  private surface(ticks: number): void {
    this.surfacedUntil = ticks + this.mg.config().submarineSurfaceTicks();
    this.sub!.setReachedTarget(true);
  }

  private torpedo(ticks: number): void {
    const mg = this.mg;
    const config = mg.config();
    const sub = this.sub!;
    if (ticks - this.lastShot < config.submarineTorpedoCooldown()) return;
    let best: Unit | null = null;
    let bestDist = Infinity;
    for (const { unit, distSquared } of mg.nearbyUnits(
      sub.tile(),
      config.submarineTorpedoRange(),
      TORPEDO_TARGETS,
      ({ unit }) =>
        isUnit(unit) && unit !== sub && isEnemyOf(this.player, unit.owner()),
    )) {
      if (
        unit.type() === UnitType.Submarine &&
        !submarineSpotted(mg, unit, distSquared)
      ) {
        continue;
      }
      if (distSquared < bestDist) {
        best = unit;
        bestDist = distSquared;
      }
    }
    if (best === null) return;
    this.lastShot = ticks;
    mg.addExecution(new ShellExecution(sub.tile(), this.player, sub, best));
    // Firing gives it away.
    this.surface(ticks);
  }

  private randomWaterNear(center: TileRef, range: number): TileRef | null {
    const mg = this.mg;
    const cx = mg.x(center);
    const cy = mg.y(center);
    for (let i = 0; i < 12; i++) {
      const x = cx + this.random.nextInt(-range, range + 1);
      const y = cy + this.random.nextInt(-range, range + 1);
      if (x < 0 || y < 0 || x >= mg.width() || y >= mg.height()) continue;
      const t = mg.ref(x, y);
      if (mg.isWater(t)) return t;
    }
    return null;
  }

  /** One step toward `goal`; false when there's nowhere to go. */
  private sail(goal: TileRef): boolean {
    const sub = this.sub!;
    if (stormHoldsBack(this.mg.frenteWeather(), sub.tile(), this.mg.ticks())) {
      return true;
    }
    const result = this.pathfinder.next(sub.tile(), goal);
    switch (result.status) {
      case PathStatus.NEXT:
        sub.move(result.node);
        return true;
      case PathStatus.COMPLETE:
        sub.move(result.node);
        return false;
      case PathStatus.NOT_FOUND:
        return false;
    }
    return true;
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
    return SubmarineExecutionSnapshot.write({
      active: this.active,
      init: initialized
        ? {
            random: w.random(this.random),
            pathfinder: waterPathFinderState(this.pathfinder),
          }
        : null,
      player: w.player(this.player),
      destination: this.destination,
      patrolCenter: this.patrolCenter,
      wanderTo: this.wanderTo,
      sub: w.unitOrNull(this.sub),
      surfacedUntil: this.surfacedUntil,
      lastShot: this.lastShot,
    });
  }

  restoreSnapshot(s: SubmarineState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.init !== null) {
      this.mg = r.game;
      this.random = r.random(s.init.random);
      this.pathfinder = restoreWaterPathFinder(r.game, s.init.pathfinder);
    }
    this.player = r.player(s.player);
    this.destination = s.destination;
    this.patrolCenter = s.patrolCenter;
    this.wanderTo = s.wanderTo;
    this.sub = r.unitOrNull(s.sub);
    this.surfacedUntil = s.surfacedUntil;
    this.lastShot = s.lastShot;
  }
}

const SubmarineStateSchema = z.object({
  active: z.boolean(),
  init: z
    .object({ random: zRandom(), pathfinder: WaterPathFinderSchema })
    .nullable(),
  player: zPlayerRef(),
  destination: zTile(),
  patrolCenter: zTile(),
  wanderTo: zTile().nullable(),
  sub: zRef().nullable(),
  surfacedUntil: zInt(),
  lastShot: zInt(),
});
type SubmarineState = z.infer<typeof SubmarineStateSchema>;

export const SubmarineExecutionSnapshot = execSnapshotType({
  name: "Submarine",
  version: 1,
  schema: SubmarineStateSchema,
  cls: () => SubmarineExecution,
});
