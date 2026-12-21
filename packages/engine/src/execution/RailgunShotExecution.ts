import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  MessageType,
  Structures,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { CHANCE_SCALE } from "@openfront/engine-lib/configuration/PulseShieldRules";
import { listNukeBreakAlliance } from "@openfront/engine-lib/execution/NukeAlliance";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import {
  zInt,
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
import { flyToward, frenteEvent, shieldOver } from "./StrikeUtil";

/** Units a railgun blast never touches. */
const UNTOUCHABLE: ReadonlySet<UnitType> = new Set([
  UnitType.AtomBomb,
  UnitType.HydrogenBomb,
  UnitType.MIRV,
  UnitType.MIRVWarhead,
  UnitType.SAMMissile,
  UnitType.RailgunShot,
  UnitType.EMField,
]);

/** Sixteen compass directions a deflected slug can be thrown towards. */
const DEFLECT_DIRECTIONS: readonly [number, number][] = [
  [1.0, 0.0],
  [0.9239, 0.3827],
  [0.7071, 0.7071],
  [0.3827, 0.9239],
  [0.0, 1.0],
  [-0.3827, 0.9239],
  [-0.7071, 0.7071],
  [-0.9239, 0.3827],
  [-1.0, 0.0],
  [-0.9239, -0.3827],
  [-0.7071, -0.7071],
  [-0.3827, -0.9239],
  [-0.0, -1.0],
  [0.3827, -0.9239],
  [0.7071, -0.7071],
  [0.9239, -0.3827],
];

/**
 * Frente Orbital — Munición electromagnética (disparo del cañón de rieles).
 *
 * Buying the ammunition fires the railgun: the slug first charges on the
 * gun for railgunChargeTicks (10 s; the target is already marked), then
 * crosses the map in a straight line (nothing can intercept it) and hits with
 * 75 % of a hydrogen bomb's power. Instead of radiation it leaves an
 * electromagnetic zone (see EMFieldExecution).
 *
 * A pulse shield of another nation covering the target meets the slug as it
 * enters the shield's zone: it deflects it to a random spot outside the zone,
 * stops it harmlessly or fails, with the odds in Config.pulseShieldOdds.
 */
export class RailgunShotExecution implements Execution {
  private active = true;
  private mg: Game;
  private shot: Unit | null = null;
  private gun: Unit | null = null;
  private chargeLeft = 0;
  /** A pulse shield already had its one chance at this slug. */
  private shieldDone = false;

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
    if (this.chargeLeft > 0) {
      const gun = this.gun;
      if (gun === null || !gun.isActive() || gun.owner() !== this.player) {
        // The gun was lost while charging: the shot fizzles.
        this.shot.delete(false);
        this.active = false;
        return;
      }
      if (gun.tile() !== this.shot.tile()) this.shot.move(gun.tile());
      this.chargeLeft--;
      return;
    }
    if (
      flyToward(
        this.mg,
        this.shot,
        this.dst,
        this.mg.config().railgunShotSpeed(),
        false,
      )
    ) {
      if (!this.shieldDone && this.meetShield()) return;
      this.impact();
      return;
    }
    if (!this.shieldDone) this.meetShield();
  }

  /**
   * Lets a pulse shield protecting the target act once the slug is inside
   * its zone. Returns true when the slug was stopped.
   */
  private meetShield(): boolean {
    const mg = this.mg;
    const shot = this.shot!;
    const shield = shieldOver(mg, this.dst, this.player);
    if (shield === null) return false;
    const range = mg.config().pulseShieldRange(shield.level());
    if (mg.euclideanDistSquared(shot.tile(), shield.tile()) > range * range) {
      return false;
    }
    this.shieldDone = true;
    const rand = new PseudoRandom(mg.ticks() * 31 + shot.id());
    const { deflect, stop } = mg.config().pulseShieldOdds(shield.level());
    const roll = rand.nextInt(0, CHANCE_SCALE);
    const owner = shield.owner();
    if (roll < deflect) {
      // Thrown off course: lands at a random spot far enough out that the
      // blast doesn't reach the shielded zone.
      // (A fixed table instead of Math.cos/sin keeps every client in sync.)
      const [ux, uy] = DEFLECT_DIRECTIONS[rand.nextInt(0, 16)];
      const outer = mg.config().railgunMagnitude().outer;
      const dist = range + outer + 10 + rand.nextInt(0, 30);
      const x = Math.round(mg.x(shield.tile()) + ux * dist);
      const y = Math.round(mg.y(shield.tile()) + uy * dist);
      this.dst = mg.ref(
        Math.min(mg.width() - 1, Math.max(0, x)),
        Math.min(mg.height() - 1, Math.max(0, y)),
      );
      shot.setTargetTile(this.dst);
      frenteEvent(
        mg,
        "shield_deflect",
        owner,
        this.player,
        shield.tile(),
        null,
        [range, shot.tile(), this.dst],
      );
      return false;
    }
    if (roll < deflect + stop) {
      frenteEvent(mg, "shield_stop", owner, this.player, shield.tile(), null, [
        range,
        shot.tile(),
      ]);
      shot.delete(false);
      this.active = false;
      return true;
    }
    frenteEvent(mg, "shield_fail", owner, this.player, shield.tile(), null, [
      range,
      shot.tile(),
      this.dst,
    ]);
    return false;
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
    // The reload belongs to the player, not the gun (see RailgunExecution).
    if (gun !== undefined) this.player.setRailgunFiredAt(this.mg.ticks());
    this.gun = gun ?? null;
    this.chargeLeft = mg.config().railgunChargeTicks();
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

    this.player.addFrenteStat("railgunShots");
    const target = mg.owner(this.dst);
    frenteEvent(
      mg,
      "railgun_fire",
      this.player,
      target.isPlayer() ? target : null,
      this.dst,
    );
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
      gun: w.unitOrNull(this.gun),
      chargeLeft: this.chargeLeft,
      shieldDone: this.shieldDone,
    });
  }

  restoreSnapshot(s: RailgunShotState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.player = r.player(s.player);
    this.dst = s.dst;
    this.shot = r.unitOrNull(s.shot);
    this.gun = r.unitOrNull(s.gun);
    this.chargeLeft = s.chargeLeft;
    this.shieldDone = s.shieldDone;
  }
}

const RailgunShotStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
  dst: zTile(),
  shot: zRef().nullable(),
  gun: zRef().nullable(),
  chargeLeft: zInt(),
  shieldDone: z.boolean(),
});
type RailgunShotState = z.infer<typeof RailgunShotStateSchema>;

export const RailgunShotExecutionSnapshot = execSnapshotType({
  name: "RailgunShot",
  version: 1,
  schema: RailgunShotStateSchema,
  cls: () => RailgunShotExecution,
});
