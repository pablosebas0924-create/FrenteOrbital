import { zInt, zRef } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

/**
 * Frente Orbital — Zona electromagnética.
 *
 * Marker left where a railgun slug lands. While it stands nobody can
 * conquer (and so build on) the scorched tiles around it (see isEMLocked).
 * After emFieldLockTicks (15 min) it fades and the tiles behave like nuclear
 * fallout: they can be cleaned by conquering them again.
 */
export class EMFieldExecution implements Execution {
  private active = true;
  private mg: Game;
  private startTick = -1;

  constructor(private field: Unit) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
    if (this.startTick === -1) this.startTick = ticks;
  }

  tick(ticks: number): void {
    if (!this.field.isActive()) {
      this.active = false;
      return;
    }
    if (ticks - this.startTick >= this.mg.config().emFieldLockTicks()) {
      this.field.delete(false);
      this.active = false;
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return true;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return EMFieldExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      field: w.unit(this.field),
      startTick: this.startTick,
    });
  }

  restoreSnapshot(s: EMFieldState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.field = r.unit(s.field);
    this.startTick = s.startTick;
  }
}

const EMFieldStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  field: zRef(),
  startTick: zInt(),
});
type EMFieldState = z.infer<typeof EMFieldStateSchema>;

export const EMFieldExecutionSnapshot = execSnapshotType({
  name: "EMField",
  version: 1,
  schema: EMFieldStateSchema,
  cls: () => EMFieldExecution,
});
