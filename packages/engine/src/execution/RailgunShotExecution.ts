import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  MessageType,
  Structures,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { listNukeBreakAlliance } from "@openfront/engine-lib/execution/NukeAlliance";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import {
  zPlayerRef,
  zRef,
  zTile,
} from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Player, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import { EMFieldExecution } from "./EMFieldExecution";
import { flyToward } from "./StrikeUtil";

/** Units a railgun blast never touches. */
const UNTOUCHABLE: ReadonlySet<UnitType> = new Set([
  UnitType.AtomBomb,
  UnitType.HydrogenBomb,
  UnitType.MIRV,
  UnitType.MIRVWarhead,
  UnitType.SAMMissile,
  UnitType.Satellite,
  UnitType.RailgunShot,
  UnitType.EMField,
]);

/**
 * Frente Orbital — Munición electromagnética (disparo del cañón de rieles).
 *
 * Buying the ammunition fires the railgun: the slug crosses the map in a
 * straight line in a few seconds (nothing can intercept it) and hits with
 * 75 % of a hydrogen bomb's power. Instead of radiation it leaves an
 * electromagnetic zone (see EMFieldExecution).
 */
export class RailgunShotExecution implements Execution {
  private active = true;
  private mg: Game;
  private shot: Unit | null = null;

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
    if (this.shot === null) {
      this.fire();
      return;
    }
    if (!this.shot.isActive()) {
      this.active = false;
      return;
    }
    if (
      flyToward(
        this.mg,
        this.shot,
        this.dst,
        this.mg.config().railgunShotSpeed(),
      )
    ) {
      this.impact();
    }
  }

  private fire(): void {
    const mg = this.mg;
    const spawn = this.player.canBuild(UnitType.RailgunShot, this.dst);
    if (spawn === false) {
      this.active = false;
      return;
    }
    const gun = this.player
      .units(UnitType.Railgun)
      .find((g) => g.tile() === spawn && !g.isInCooldown());
    gun?.launch();
    this.shot = this.player.buildUnit(UnitType.RailgunShot, spawn, {
      targetTile: this.dst,
    });

    // Same diplomacy as a hydrogen bomb, scaled to the blast.
    const angered = listNukeBreakAlliance({
      game: mg,
      targetTile: this.dst,
      magnitude: mg.config().railgunMagnitude(),
      threshold: 750,
    });
    for (const incoming of this.player.incomingAllianceRequests()) {
      if (angered.has(incoming.requestor().smallID())) incoming.reject();
    }
    for (const id of angered) {
      const other = mg.playerBySmallID(id);
      if (!other.isPlayer() || other === this.player) continue;
      const alliance = this.player.allianceWith(other);
      if (alliance !== null) this.player.breakAlliance(alliance);
      other.updateRelation(this.player, -100);
    }

    const target = mg.owner(this.dst);
    if (target.isPlayer() && target !== this.player) {
      mg.displayIncomingUnit(
        this.shot.id(),
        "events_display.railgun_inbound",
        MessageType.HYDROGEN_BOMB_INBOUND,
        target.id(),
      );
    }
  }

  private impact(): void {
    const mg = this.mg;
    const config = mg.config();
    const shot = this.shot!;
    const { inner, outer } = config.railgunMagnitude();
    const inner2 = inner * inner;
    const rand = new PseudoRandom(mg.ticks() + shot.id());

    const hit: TileRef[] = [];
    mg.circleSearch(this.dst, outer, (tile: TileRef, d2: number) => {
      if (mg.isImpassable(tile)) return true;
      // Ragged edge: about half the outer ring is scorched.
      if (d2 > inner2 && rand.chance(2)) return true;
      hit.push(tile);
      return true;
    });

    const tilesPerPlayer = new Map<Player, number>();
    for (const tile of hit) {
      const owner = mg.owner(tile);
      if (owner.isPlayer()) {
        owner.relinquish(tile);
        tilesPerPlayer.set(owner, (tilesPerPlayer.get(owner) ?? 0) + 1);
      }
      if (mg.isLand(tile)) {
        mg.setFallout(tile, true);
      }
      mg.queueNukeImpact(tile);
    }

    for (const [player, numTiles] of tilesPerPlayer) {
      const before = player.numTilesOwned() + numTiles;
      const maxTroops = config.maxTroops(player);
      for (let i = 0; i < numTiles; i++) {
        player.removeTroops(
          config.nukeDeathFactor(
            UnitType.HydrogenBomb,
            player.troops(),
            before - i,
            maxTroops,
          ),
        );
      }
    }

    const outer2 = outer * outer;
    for (const unit of mg.units()) {
      if (UNTOUCHABLE.has(unit.type())) continue;
      if (mg.euclideanDistSquared(this.dst, unit.tile()) < outer2) {
        const friendly = this.player.isFriendly(unit.owner(), true);
        unit.delete(true, friendly ? undefined : this.player);
      }
    }
    const redraw2 = (outer + 16) * (outer + 16);
    for (const unit of mg.units()) {
      if (
        Structures.has(unit.type()) &&
        mg.euclideanDistSquared(this.dst, unit.tile()) < redraw2
      ) {
        unit.touch();
      }
    }

    const field = this.player.buildUnit(
      UnitType.EMField,
      this.dst,
      { targetTile: this.dst },
      true,
    );
    mg.addExecution(new EMFieldExecution(field));

    for (const [impacted] of tilesPerPlayer) {
      if (impacted === this.player) continue;
      mg.displayMessage(
        "events_display.railgun_impact",
        MessageType.NUKE_DETONATED,
        impacted.id(),
        undefined,
        { name: this.player.displayName() },
        undefined,
        this.player.id(),
      );
    }

    shot.setReachedTarget();
    shot.delete(false);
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
    return RailgunShotExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      player: w.player(this.player),
      dst: this.dst,
      shot: w.unitOrNull(this.shot),
    });
  }

  restoreSnapshot(s: RailgunShotState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.player = r.player(s.player);
    this.dst = s.dst;
    this.shot = r.unitOrNull(s.shot);
  }
}

const RailgunShotStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
  dst: zTile(),
  shot: zRef().nullable(),
});
type RailgunShotState = z.infer<typeof RailgunShotStateSchema>;

export const RailgunShotExecutionSnapshot = execSnapshotType({
  name: "RailgunShot",
  version: 1,
  schema: RailgunShotStateSchema,
  cls: () => RailgunShotExecution,
});
