import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { zInt, zRef } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import { alliedTradeGold, flyToward } from "./StrikeUtil";

/**
 * Frente Orbital — Avión comercial.
 *
 * The air version of a trade ship: flies straight from its airport to the
 * destination airport. On landing both owners earn gold (half of what a
 * trade ship would make on that distance; a domestic flight pays its owner
 * once). Enemy fighters can shoot it down.
 */
export class CargoPlaneExecution implements Execution {
  private active = true;
  private mg: Game;
  private plane: Unit | null = null;
  private distance = 0;

  constructor(
    private src: Unit,
    private dst: Unit,
  ) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (this.plane === null) {
      if (!this.src.isActive() || !this.dst.isActive()) {
        this.active = false;
        return;
      }
      const owner = this.src.owner();
      if (owner.canBuild(UnitType.CargoPlane, this.src.tile()) === false) {
        this.active = false;
        return;
      }
      this.plane = owner.buildUnit(UnitType.CargoPlane, this.src.tile(), {
        targetUnit: this.dst,
      });
      this.distance = this.mg.manhattanDist(this.src.tile(), this.dst.tile());
      return;
    }

    const plane = this.plane;
    if (!plane.isActive()) {
      this.active = false;
      return;
    }
    const owner = plane.owner();
    const dstOwner = this.dst.owner();
    if (
      !this.dst.isActive() ||
      (dstOwner !== owner && !dstOwner.canTrade(owner))
    ) {
      plane.delete(false);
      this.active = false;
      return;
    }
    if (
      flyToward(
        this.mg,
        plane,
        this.dst.tile(),
        this.mg.config().cargoPlaneSpeed(),
      )
    ) {
      this.land();
    }
  }

  private land(): void {
    const plane = this.plane!;
    const owner = plane.owner();
    const dstOwner = this.dst.owner();
    const gold = alliedTradeGold(
      this.mg,
      owner,
      dstOwner,
      this.mg.config().tradeShipGold(this.distance, owner) / 2n + 1n,
    );
    owner.addGold(gold, this.dst.tile());
    owner.addTradeGold(gold);
    if (dstOwner !== owner) {
      dstOwner.addGold(gold, this.dst.tile());
      dstOwner.addTradeGold(gold);
    }
    plane.setReachedTarget();
    plane.delete(false);
    this.active = false;
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return CargoPlaneExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      src: w.unit(this.src),
      dst: w.unit(this.dst),
      plane: w.unitOrNull(this.plane),
      distance: this.distance,
    });
  }

  restoreSnapshot(s: CargoPlaneState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.src = r.unit(s.src);
    this.dst = r.unit(s.dst);
    this.plane = r.unitOrNull(s.plane);
    this.distance = s.distance;
  }
}

const CargoPlaneStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  src: zRef(),
  dst: zRef(),
  plane: zRef().nullable(),
  distance: zInt(),
});
type CargoPlaneState = z.infer<typeof CargoPlaneStateSchema>;

export const CargoPlaneExecutionSnapshot = execSnapshotType({
  name: "CargoPlane",
  version: 1,
  schema: CargoPlaneStateSchema,
  cls: () => CargoPlaneExecution,
});
