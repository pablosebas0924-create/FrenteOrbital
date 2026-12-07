import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  MessageType,
  Structures,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import {
  zInt,
  zPlayerRef,
  zRef,
  zTile,
} from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, isUnit, Player, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import {
  isEnemyOf,
  spawnBlastFx,
  STRIKE_TARGET_TYPES,
  tilesInRadius,
} from "./StrikeUtil";

/**
 * Frente Orbital — Cañón orbital.
 *
 * Fired by a charged satellite at any enemy tile. After a short warning (the
 * targeting beacon flickers on the map) a kinetic round lands: enemy land in
 * the radius is burnt to no-man's-land, troops die and every enemy unit and
 * structure inside is destroyed. It cannot be intercepted and leaves no
 * fallout.
 */
export class OrbitalStrikeExecution implements Execution {
  private active = true;
  private mg: Game;
  private strike: Unit | null = null;
  private impactTick = 0;

  constructor(
    private player: Player,
    private dst: TileRef,
  ) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
    if (!mg.isValidRef(this.dst)) {
      this.active = false;
    }
  }

  tick(ticks: number): void {
    if (this.strike === null) {
      this.fire(ticks);
      return;
    }
    if (!this.strike.isActive()) {
      this.active = false;
      return;
    }
    if (ticks >= this.impactTick) {
      this.impact();
    }
  }

  private fire(ticks: number): void {
    const spawn = this.player.canBuild(UnitType.OrbitalStrike, this.dst);
    if (spawn === false) {
      this.active = false;
      return;
    }
    const sat = this.player
      .units(UnitType.Satellite)
      .find((s) => s.isActive() && !s.isInCooldown());
    if (sat === undefined) {
      this.active = false;
      return;
    }
    sat.launch();
    this.strike = this.player.buildUnit(UnitType.OrbitalStrike, this.dst, {
      targetTile: this.dst,
    });
    this.impactTick = ticks + this.mg.config().orbitalStrikeDelay();

    const target = this.mg.owner(this.dst);
    if (target.isPlayer()) {
      this.mg.displayMessage(
        "events_display.orbital_strike_inbound",
        MessageType.NUKE_INBOUND,
        target.id(),
        undefined,
        { name: this.player.displayName() },
        this.strike.id(),
      );
    }
  }

  private impact(): void {
    const mg = this.mg;
    const radius = mg.config().orbitalStrikeRadius();
    const tiles = tilesInRadius(mg, this.dst, radius);

    const hits = new Map<Player, number>();
    for (const tile of tiles) {
      const owner = mg.owner(tile);
      if (owner.isPlayer() && isEnemyOf(this.player, owner)) {
        owner.relinquish(tile);
        hits.set(owner, (hits.get(owner) ?? 0) + 1);
      }
    }
    for (const [victim, n] of hits) {
      const before = victim.numTilesOwned() + n;
      const share = Math.min(0.5, (n / Math.max(1, before)) * 3 + 0.05);
      victim.removeTroops(Math.floor(victim.troops() * share));
      mg.displayMessage(
        "events_display.orbital_strike_hit",
        MessageType.NUKE_DETONATED,
        victim.id(),
        undefined,
        { name: this.player.displayName() },
        undefined,
        this.player.id(),
      );
    }

    const targets = mg.nearbyUnits(
      this.dst,
      radius + 1,
      STRIKE_TARGET_TYPES,
      ({ unit }) => isUnit(unit) && isEnemyOf(this.player, unit.owner()),
      true,
    );
    for (const { unit } of targets) {
      if (isUnit(unit) && unit.isActive()) {
        unit.delete(true, this.player);
      }
    }
    // Repaint structures at the crater edge.
    for (const { unit } of mg.nearbyUnits(
      this.dst,
      radius + 16,
      Structures.types,
    )) {
      if (isUnit(unit)) unit.touch();
    }

    spawnBlastFx(mg, this.player, tiles, 5, mg.ticks() * 104729 + this.dst);
    this.strike!.setReachedTarget();
    this.strike!.delete(false);
    this.active = false;
  }

  owner(): Player {
    return this.player;
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return OrbitalStrikeExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      player: w.player(this.player),
      dst: this.dst,
      strike: w.unitOrNull(this.strike),
      impactTick: this.impactTick,
    });
  }

  restoreSnapshot(s: OrbitalStrikeState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.player = r.player(s.player);
    this.dst = s.dst;
    this.strike = r.unitOrNull(s.strike);
    this.impactTick = s.impactTick;
  }
}

const OrbitalStrikeStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
  dst: zTile(),
  strike: zRef().nullable(),
  impactTick: zInt(),
});
type OrbitalStrikeState = z.infer<typeof OrbitalStrikeStateSchema>;

export const OrbitalStrikeExecutionSnapshot = execSnapshotType({
  name: "OrbitalStrike",
  version: 1,
  schema: OrbitalStrikeStateSchema,
  cls: () => OrbitalStrikeExecution,
});
