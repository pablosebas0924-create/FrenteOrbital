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
 * Frente Orbital — Base espacial. Passive structure: while it stands, its
 * owner can launch satellites (see PlayerImpl.satelliteSpawn).
 */
export class SpacePortExecution implements Execution {
  private active = true;
  private mg: Game;

  constructor(private spacePort: Unit) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (!this.spacePort.isActive()) {
      this.active = false;
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return SpacePortExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      spacePort: w.unit(this.spacePort),
    });
  }

  restoreSnapshot(s: SpacePortState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.spacePort = r.unit(s.spacePort);
  }
}

const SpacePortStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  spacePort: zRef(),
});
type SpacePortState = z.infer<typeof SpacePortStateSchema>;

export const SpacePortExecutionSnapshot = execSnapshotType({
  name: "SpacePort",
  version: 1,
  schema: SpacePortStateSchema,
  cls: () => SpacePortExecution,
});
