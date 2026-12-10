import {
  TECH_BRANCHES,
  TechBranch,
} from "@openfront/engine-lib/configuration/TechTree";
import { zPlayerRef } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Player } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

/**
 * Frente Orbital — "Investigar": pays for the next level of a tech branch and
 * starts researching it (one research at a time; see TechTreeExecution for
 * when it finishes).
 */
export class ResearchExecution implements Execution {
  constructor(
    private player: Player,
    private branch: TechBranch,
  ) {}

  init(_mg: Game, _ticks: number): void {
    if (TECH_BRANCHES.includes(this.branch)) {
      this.player.startResearch(this.branch);
    }
  }

  tick(_: number): void {}

  isActive(): boolean {
    return false;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return ResearchExecutionSnapshot.write({
      player: w.player(this.player),
      branch: this.branch,
    });
  }

  restoreSnapshot(s: ResearchState, r: SnapshotReader): void {
    this.player = r.player(s.player);
    this.branch = s.branch;
  }
}

const ResearchStateSchema = z.object({
  player: zPlayerRef(),
  branch: z.enum(["naval", "air", "nuclear", "energy", "civil"]),
});
type ResearchState = z.infer<typeof ResearchStateSchema>;

export const ResearchExecutionSnapshot = execSnapshotType({
  name: "Research",
  version: 1,
  schema: ResearchStateSchema,
  cls: () => ResearchExecution,
});
