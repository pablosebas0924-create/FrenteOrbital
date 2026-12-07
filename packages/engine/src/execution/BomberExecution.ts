import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  MessageType,
  Structures,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import {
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

/** Damage one SAM shot deals to a bomber (bombers have 300 health). */
const SAM_SHOT_DAMAGE = 180;

/**
 * Frente Orbital — Bombardero.
 *
 * Takes off from the owner's nearest free airport, flies in a straight line
 * to the target, carpet-bombs it and flies home. Bombs kill troops and knock
 * one level off every enemy structure in the blast; they don't conquer land.
 * Enemy SAM launchers in range shoot at it (each shot puts the SAM on
 * cooldown, so bombers can also be used to drain air defences).
 */
export class BomberExecution implements Execution {
  private active = true;
  private mg: Game;
  private bomber: Unit | null = null;
  private home: Unit | null = null;
  private returning = false;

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
    if (this.bomber === null) {
      this.takeOff();
      return;
    }
    if (!this.bomber.isActive()) {
      this.active = false;
      return;
    }

    this.antiAir();
    if (!this.bomber.isActive()) {
      this.active = false;
      return;
    }

    const goal = this.returning ? this.homeTile() : this.dst;
    if (goal === null) {
      // No airport left to land at: the plane is lost.
      this.bomber.delete(true);
      this.active = false;
      return;
    }
    if (this.fly(goal)) {
      if (!this.returning) {
        this.dropBombs();
        this.returning = true;
        // Clear the target ring on the way home.
        this.bomber.setTargetTile(undefined);
        this.bomber.touch();
      } else {
        this.bomber.delete(false);
        this.active = false;
      }
    }
  }

  private takeOff(): void {
    const spawn = this.player.canBuild(UnitType.Bomber, this.dst);
    if (spawn === false) {
      this.active = false;
      return;
    }
    const airport = this.player
      .units(UnitType.Airport)
      .find((a) => a.tile() === spawn && !a.isInCooldown());
    if (airport === undefined) {
      this.active = false;
      return;
    }
    this.home = airport;
    this.bomber = this.player.buildUnit(UnitType.Bomber, spawn, {
      targetTile: this.dst,
      targetUnit: airport,
    });
    airport.launch();

    const target = this.mg.owner(this.dst);
    if (target.isPlayer()) {
      this.mg.displayMessage(
        "events_display.bombers_inbound",
        MessageType.NUKE_INBOUND,
        target.id(),
        undefined,
        { name: this.player.displayName() },
        this.bomber.id(),
      );
    }
  }

  /** Moves toward `goal`; returns true once there. */
  private fly(goal: TileRef): boolean {
    const bomber = this.bomber!;
    const mg = this.mg;
    const x = mg.x(bomber.tile());
    const y = mg.y(bomber.tile());
    const dx = mg.x(goal) - x;
    const dy = mg.y(goal) - y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const speed = mg.config().bomberSpeed();
    if (dist <= speed) {
      bomber.move(goal);
      return true;
    }
    const nx = Math.round(x + (dx / dist) * speed);
    const ny = Math.round(y + (dy / dist) * speed);
    bomber.move(mg.ref(nx, ny));
    return false;
  }

  private homeTile(): TileRef | null {
    const home = this.home;
    if (home !== null && home.isActive() && home.owner() === this.player) {
      return home.tile();
    }
    // Divert to any other airport we still own.
    const other = this.player
      .units(UnitType.Airport)
      .find((a) => a.isActive() && !a.isUnderConstruction());
    if (other === undefined) return null;
    this.home = other;
    return other.tile();
  }

  private antiAir(): void {
    const bomber = this.bomber!;
    const config = this.mg.config();
    const maxRange = config.samRange(10);
    const sams = this.mg.nearbyUnits(
      bomber.tile(),
      maxRange,
      UnitType.SAMLauncher,
      ({ unit, distSquared }) => {
        if (!isUnit(unit)) return false;
        if (unit.isUnderConstruction() || unit.isInCooldown()) return false;
        if (!isEnemyOf(this.player, unit.owner())) return false;
        const r = config.samRange(unit.level());
        return distSquared <= r * r;
      },
    );
    if (sams.length === 0) return;
    // One shot per tick, from the closest SAM.
    sams.sort((a, b) => a.distSquared - b.distSquared);
    const sam = sams[0].unit;
    sam.launch();
    bomber.modifyHealth(-SAM_SHOT_DAMAGE, sam.owner());
    if (!bomber.isActive()) {
      this.mg.displayMessage(
        "events_display.bomber_shot_down",
        MessageType.UNIT_DESTROYED,
        this.player.id(),
      );
    }
  }

  private dropBombs(): void {
    const mg = this.mg;
    const config = mg.config();
    const tiles = tilesInRadius(mg, this.dst, config.bomberBlastRadius());

    const hits = new Map<Player, number>();
    for (const tile of tiles) {
      const owner = mg.owner(tile);
      if (owner.isPlayer() && isEnemyOf(this.player, owner)) {
        hits.set(owner, (hits.get(owner) ?? 0) + 1);
      }
    }
    for (const [victim, n] of hits) {
      const share = Math.min(0.35, n * config.bomberTroopLossPerTile());
      victim.removeTroops(Math.floor(victim.troops() * share));
      mg.displayMessage(
        "events_display.bombed",
        MessageType.NUKE_DETONATED,
        victim.id(),
        undefined,
        { name: this.player.displayName() },
        undefined,
        this.player.id(),
      );
    }

    const radius = config.bomberBlastRadius();
    const targets = mg.nearbyUnits(
      this.dst,
      radius,
      STRIKE_TARGET_TYPES,
      ({ unit }) => isUnit(unit) && isEnemyOf(this.player, unit.owner()),
      true,
    );
    for (const { unit } of targets) {
      if (!isUnit(unit) || !unit.isActive()) continue;
      if (Structures.has(unit.type())) {
        unit.decreaseLevel(this.player);
      } else if (unit.type() === UnitType.Warship) {
        unit.modifyHealth(-400, this.player);
      } else {
        unit.delete(true, this.player);
      }
    }

    spawnBlastFx(mg, this.player, tiles, 7, mg.ticks() * 7919 + this.dst);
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
    return BomberExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      player: w.player(this.player),
      dst: this.dst,
      bomber: w.unitOrNull(this.bomber),
      home: w.unitOrNull(this.home),
      returning: this.returning,
    });
  }

  restoreSnapshot(s: BomberState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.player = r.player(s.player);
    this.dst = s.dst;
    this.bomber = r.unitOrNull(s.bomber);
    this.home = r.unitOrNull(s.home);
    this.returning = s.returning;
  }
}

const BomberStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
  dst: zTile(),
  bomber: zRef().nullable(),
  home: zRef().nullable(),
  returning: z.boolean(),
});
type BomberState = z.infer<typeof BomberStateSchema>;

export const BomberExecutionSnapshot = execSnapshotType({
  name: "Bomber",
  version: 1,
  schema: BomberStateSchema,
  cls: () => BomberExecution,
});
