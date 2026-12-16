import { zPlayerRef } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { borrow, repay } from "../game/FrenteDebt";
import { Execution, Game, Player } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

/**
 * Frente Orbital — "Crédito": borrows gold (up to the nation's limit, see
 * game/FrenteDebt) or pays some of the debt back. Does nothing unless the
 * game has credit on.
 */
export class DebtExecution implements Execution {
  constructor(
    private player: Player,
    private action: "borrow" | "repay",
    private amount: number,
  ) {}

  init(mg: Game, ticks: number): void {
    const cfg = mg.config().debt();
    if (!cfg.enabled || !this.player.isAlive()) return;
    const amount = BigInt(Math.max(0, Math.floor(this.amount)));
    const account = this.player.debtAccount();
    if (this.action === "borrow") {
      const lent = borrow(
        account,
        amount,
        mg.config().debtLimit(this.player.numTilesOwned()),
        ticks,
        cfg.repayTicks,
      );
      // Not income: a loan is set straight onto the treasury.
      if (lent > 0n) this.player.setGold(this.player.gold() + lent);
    } else {
      const gold = this.player.gold();
      const paid = repay(account, amount < gold ? amount : gold);
      this.player.removeGold(paid);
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
    return DebtExecutionSnapshot.write({
      player: w.player(this.player),
      action: this.action,
      amount: this.amount,
    });
  }

  restoreSnapshot(s: DebtState, r: SnapshotReader): void {
    this.player = r.player(s.player);
    this.action = s.action;
    this.amount = s.amount;
  }
}

const DebtStateSchema = z.object({
  player: zPlayerRef(),
  action: z.enum(["borrow", "repay"]),
  amount: z.number(),
});
type DebtState = z.infer<typeof DebtStateSchema>;

export const DebtExecutionSnapshot = execSnapshotType({
  name: "Debt",
  version: 1,
  schema: DebtStateSchema,
  cls: () => DebtExecution,
});
