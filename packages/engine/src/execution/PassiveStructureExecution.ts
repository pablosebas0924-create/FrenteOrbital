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
import { frenteEvent } from "./StrikeUtil";

/**
 * Frente Orbital — passive structures (military base, pulse shield): they
 * only need to exist; other code reads them where they stand.
 */
export class PassiveStructureExecution implements Execution {
  private active = true;
  private mg: Game;
  /** A finished pulse shield shows its dome once (cosmetic). */
  private raised = false;

  constructor(private structure: Unit) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    const s = this.structure;
    if (!s.isActive()) {
      this.active = false;
      return;
    }
    if (
      !this.raised &&
      s.type() === UnitType.PulseShield &&
      !s.isUnderConstruction()
    ) {
      this.raised = true;
      frenteEvent(this.mg, "shield_up", s.owner(), null, s.tile(), null, [
        this.mg.config().pulseShieldRange(s.level()),
      ]);
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return PassiveStructureExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      structure: w.unit(this.structure),
      raised: this.raised,
    });
  }

  restoreSnapshot(s: PassiveStructureState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.structure = r.unit(s.structure);
    this.raised = s.raised ?? true;
  }
}

const PassiveStructureStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  structure: zRef(),
  raised: z.boolean().optional(),
});
type PassiveStructureState = z.infer<typeof PassiveStructureStateSchema>;

export const PassiveStructureExecutionSnapshot = execSnapshotType({
  name: "PassiveStructure",
  version: 1,
  schema: PassiveStructureStateSchema,
  cls: () => PassiveStructureExecution,
});
