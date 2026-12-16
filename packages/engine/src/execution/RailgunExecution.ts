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
 * Frente Orbital — Cañón de rieles.
 *
 * One per player. Reloads railgunCooldown ticks after each shot. When it is
 * mounted on an aircraft carrier (built on the carrier's tile) it travels
 * with the carrier and is lost with it.
 */
export class RailgunExecution implements Execution {
  private active = true;
  private mg: Game;

  constructor(private railgun: Unit) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
    // A gun built while the player's last one was still reloading starts
    // reloading from that same shot: scrapping and rebuilding the railgun
    // doesn't skip the cooldown.
    const fired = this.railgun.owner().railgunFiredAt();
    const queue = this.railgun.missileTimerQueue();
    if (
      fired !== null &&
      ticks - fired < mg.config().railgunCooldown() &&
      queue.length === 0
    ) {
      // launch() also tells the clients; then date it back to the shot.
      this.railgun.launch();
      queue[queue.length - 1] = fired;
    }
  }

  tick(ticks: number): void {
    const gun = this.railgun;
    if (!gun.isActive()) {
      this.active = false;
      return;
    }
    // Only one railgun per player: one captured on top of our own is scrapped.
    const guns = gun.owner().units(UnitType.Railgun);
    if (guns.length > 1 && guns[0] !== gun) {
      gun.delete(true);
      this.active = false;
      return;
    }
    const carrier = gun.targetUnit();
    if (carrier !== undefined) {
      if (!carrier.isActive() || carrier.owner() !== gun.owner()) {
        gun.delete(true);
        this.active = false;
        return;
      }
      if (carrier.tile() !== gun.tile()) {
        gun.move(carrier.tile());
      }
    }
    if (gun.isUnderConstruction()) {
      return;
    }
    const front = gun.missileTimerQueue()[0];
    if (
      front !== undefined &&
      ticks - front >= this.mg.config().railgunCooldown()
    ) {
      gun.reloadMissile();
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return RailgunExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      railgun: w.unit(this.railgun),
    });
  }

  restoreSnapshot(s: RailgunState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.railgun = r.unit(s.railgun);
  }
}

const RailgunStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  railgun: zRef(),
});
type RailgunState = z.infer<typeof RailgunStateSchema>;

export const RailgunExecutionSnapshot = execSnapshotType({
  name: "Railgun",
  version: 1,
  schema: RailgunStateSchema,
  cls: () => RailgunExecution,
});
