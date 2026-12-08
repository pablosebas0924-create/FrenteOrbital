import { TileRef } from "@openfront/engine-api/game/GameMap";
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

/** Ticks between shrink steps. */
const STEP = 10;

/**
 * Frente Orbital — Zona electromagnética.
 *
 * Left where a railgun slug lands. Nobody can conquer (and so build on) the
 * scorched tiles inside it (see isEMLocked). Over emFieldLockTicks (10 min)
 * it shrinks steadily: the unowned scorched ground it uncovers is cleaned,
 * and at the end the zone is gone. Its health is the fraction left
 * (maxHealth = full size), so clients can draw the current radius.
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
    const field = this.field;
    if (!field.isActive()) {
      this.active = false;
      return;
    }
    const elapsed = ticks - this.startTick;
    if (elapsed % STEP !== 0) return;
    const config = this.mg.config();
    const duration = config.emFieldLockTicks();
    const max = config.unitInfo(UnitType.EMField).maxHealth ?? 1000;
    const outer = config.railgunMagnitude().outer;
    const oldR = (outer * field.health()) / max;
    const left = Math.max(
      0,
      Math.floor((max * (duration - elapsed)) / duration),
    );
    const newR = (outer * left) / max;
    this.clearRing(newR, oldR);
    if (left <= 0) {
      field.delete(false);
      this.active = false;
      return;
    }
    if (left < field.health()) {
      field.modifyHealth(left - field.health());
    }
  }

  /** Cleans unowned scorched tiles between the two radii. */
  private clearRing(inner: number, outer: number): void {
    const mg = this.mg;
    const center = this.field.tile();
    const in2 = inner * inner;
    const out2 = outer * outer;
    mg.circleSearch(center, Math.ceil(outer), (tile: TileRef, d2: number) => {
      if (
        (inner <= 0 || d2 > in2) &&
        d2 <= out2 &&
        !mg.hasOwner(tile) &&
        mg.hasFallout(tile)
      ) {
        mg.setFallout(tile, false);
      }
      return false;
    });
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
