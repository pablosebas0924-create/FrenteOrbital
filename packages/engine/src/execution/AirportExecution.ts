import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { zRef } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

/**
 * Frente Orbital — Aeropuerto.
 *
 * Each level of the airport is one bomber squadron. A sortie pushes a timer
 * onto the airport's queue (Unit.launch); the squadron is ready again once
 * its bomber is back on the ground and the refuel time has passed.
 */
export class AirportExecution implements Execution {
  private active = true;
  private mg: Game;

  constructor(private airport: Unit) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (this.airport.isUnderConstruction()) {
      return;
    }
    if (!this.airport.isActive()) {
      this.active = false;
      return;
    }
    const queue = this.airport.missileTimerQueue();
    const front = queue[0];
    if (front === undefined) {
      return;
    }
    let airborne = 0;
    for (const bomber of this.mg.units(UnitType.Bomber)) {
      if (bomber.isActive() && bomber.targetUnit() === this.airport) {
        airborne++;
      }
    }
    if (
      queue.length > airborne &&
      this.mg.ticks() - front >= this.mg.config().airportCooldown()
    ) {
      this.airport.reloadMissile();
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return AirportExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      airport: w.unit(this.airport),
    });
  }

  restoreSnapshot(s: AirportState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.airport = r.unit(s.airport);
  }
}

const AirportStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  airport: zRef(),
});
type AirportState = z.infer<typeof AirportStateSchema>;

export const AirportExecutionSnapshot = execSnapshotType({
  name: "Airport",
  version: 1,
  schema: AirportStateSchema,
  cls: () => AirportExecution,
});
