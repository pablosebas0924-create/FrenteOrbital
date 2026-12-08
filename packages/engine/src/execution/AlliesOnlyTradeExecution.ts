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
 * Frente Orbital — "Comerciar solo con aliados". While on, the player's
 * ports and airports only trade with allies and teammates (see
 * PlayerImpl.canTrade). Trade between allies pays a little more.
 */
export class AlliesOnlyTradeExecution implements Execution {
  constructor(
    private player: Player,
    private enabled: boolean,
  ) {}

  init(mg: Game, _: number): void {
    this.player.setAlliesOnlyTrade(this.enabled);
  }

  tick(_: number): void {}

  isActive(): boolean {
    return false;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return AlliesOnlyTradeExecutionSnapshot.write({
      player: w.player(this.player),
      enabled: this.enabled,
    });
  }

  restoreSnapshot(s: AlliesOnlyTradeState, r: SnapshotReader): void {
    this.player = r.player(s.player);
    this.enabled = s.enabled;
  }
}

const AlliesOnlyTradeStateSchema = z.object({
  player: zPlayerRef(),
  enabled: z.boolean(),
});
type AlliesOnlyTradeState = z.infer<typeof AlliesOnlyTradeStateSchema>;

export const AlliesOnlyTradeExecutionSnapshot = execSnapshotType({
  name: "AlliesOnlyTrade",
  version: 1,
  schema: AlliesOnlyTradeStateSchema,
  cls: () => AlliesOnlyTradeExecution,
});
