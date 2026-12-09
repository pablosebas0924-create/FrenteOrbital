import { GameUpdateType } from "@openfront/engine-api/game/GameUpdates";
import { TECH_BRANCHES } from "@openfront/engine-lib/configuration/TechTree";
import { zInt } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

/** How often every client hears the whole tech state. */
const BROADCAST_TICKS = 20;

/**
 * Frente Orbital — runs the tech tree when it is on: finishes researches
 * whose time is up (announcing it to the researcher) and keeps every client
 * up to date with each nation's levels, for the tree screen.
 */
export class TechTreeExecution implements Execution {
  private mg: Game;
  private lastBroadcast = -1000;

  init(mg: Game, _ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (!this.mg.config().techTreeEnabled()) return;
    let changed = false;
    for (const p of this.mg.players()) {
      const done = p.completeResearch(ticks);
      if (done === null) continue;
      changed = true;
      this.mg.addUpdate({
        type: GameUpdateType.FrenteEvent,
        kind: "research_done",
        player: p.smallID(),
        other: null,
        tile: null,
        label: done,
        points: [p.techLevels()[done]],
      });
    }
    const researching = this.mg.players().some((p) => p.research() !== null);
    if (
      changed ||
      ticks - this.lastBroadcast >= BROADCAST_TICKS ||
      (researching && ticks - this.lastBroadcast >= 5)
    ) {
      this.lastBroadcast = ticks;
      this.mg.addUpdate({
        type: GameUpdateType.FrenteTech,
        players: this.mg.players().map((p) => {
          const levels = p.techLevels();
          const r = p.research();
          return {
            player: p.smallID(),
            levels: TECH_BRANCHES.map((b) => levels[b]),
            branch: r?.branch ?? null,
            startTick: r?.startTick ?? 0,
            endTick: r?.endTick ?? 0,
          };
        }),
      });
    }
  }

  isActive(): boolean {
    return true;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(_w: SnapshotWriter): ExecRecord {
    return TechTreeExecutionSnapshot.write({
      initialized: this.mg !== undefined,
      lastBroadcast: this.lastBroadcast,
    });
  }

  restoreSnapshot(s: TechTreeState, r: SnapshotReader): void {
    if (s.initialized) this.mg = r.game;
    this.lastBroadcast = s.lastBroadcast;
  }
}

const TechTreeStateSchema = z.object({
  initialized: z.boolean(),
  lastBroadcast: zInt(),
});
type TechTreeState = z.infer<typeof TechTreeStateSchema>;

export const TechTreeExecutionSnapshot = execSnapshotType({
  name: "TechTree",
  version: 1,
  schema: TechTreeStateSchema,
  cls: () => TechTreeExecution,
});
