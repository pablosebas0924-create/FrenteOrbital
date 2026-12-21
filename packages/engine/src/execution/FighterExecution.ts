import { TileRef } from "@openfront/engine-api/game/GameMap";
import { MessageType, UnitType } from "@openfront/engine-api/game/GameTypes";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import {
  zInt,
  zPlayerRef,
  zRandom,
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
import { damageUnit, flyToward, isEnemyOf, spawnBlastFx } from "./StrikeUtil";

/** What a fighter will engage, most wanted first. */
const TARGETS: readonly UnitType[] = [
  UnitType.AlienShip,
  UnitType.Fighter,
  UnitType.CargoPlane,
  UnitType.TransportShip,
  UnitType.Warship,
  UnitType.AircraftCarrier,
  // The aliens' towers first: they shoot back.
  UnitType.AlienTower,
  UnitType.AlienShieldGenerator,
  UnitType.AlienNest,
  UnitType.AlienIncubator,
  UnitType.AlienBeacon,
  UnitType.AlienExtractor,
];

/** Health fraction below which a fighter flies home to repair. */
const REPAIR_BELOW = 0.4;
/** Frente Orbital tech tree: the owner researched "Mk II" fighters. */
function mk2(p: Player): boolean {
  return p.techLevels().air >= 3;
}

/** Damage one enemy SAM shot deals to a fighter. */
const SAM_SHOT_DAMAGE = 450;
/**
 * Waypoints of the patrol orbit around home: unit vectors every 15°, written
 * out as constants so every client computes the same tiles.
 */
const ORBIT: readonly (readonly [number, number])[] = [
  [1.0, 0.0],
  [0.9659, 0.2588],
  [0.866, 0.5],
  [0.7071, 0.7071],
  [0.5, 0.866],
  [0.2588, 0.9659],
  [0.0, 1.0],
  [-0.2588, 0.9659],
  [-0.5, 0.866],
  [-0.7071, 0.7071],
  [-0.866, 0.5],
  [-0.9659, 0.2588],
  [-1.0, 0.0],
  [-0.9659, -0.2588],
  [-0.866, -0.5],
  [-0.7071, -0.7071],
  [-0.5, -0.866],
  [-0.2588, -0.9659],
  [-0.0, -1.0],
  [0.2588, -0.9659],
  [0.5, -0.866],
  [0.7071, -0.7071],
  [0.866, -0.5],
  [0.9659, -0.2588],
];

/** Fighters whose home is `carrier`. */
export function fightersOn(player: Player, carrier: Unit): number {
  let n = 0;
  for (const f of player.units(UnitType.Fighter)) {
    if (f.targetUnit() === carrier) n++;
  }
  return n;
}

/**
 * Frente Orbital — Caza (F-35).
 *
 * Works like a warship of the air. It belongs to a home (a military base or
 * an aircraft carrier), patrols around it, and engages enemy aircraft and
 * ships that come within its patrol range. When badly damaged it flies home
 * and repairs on the ground; if its home is lost it diverts to another one,
 * or crashes when there is none. Enemy SAM launchers shoot at it.
 */
export class FighterExecution implements Execution {
  private active = true;
  private mg: Game;
  private random: PseudoRandom;
  private fighter: Unit | null = null;
  private target: Unit | null = null;
  private patrolPoint: TileRef | null = null;
  private repairing = false;
  private lastShot = -1000;
  private orbitIndex = 0;

  constructor(
    private player: Player,
    private dst: TileRef,
  ) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
    this.random ??= new PseudoRandom(ticks + this.dst);
    if (!mg.isValidRef(this.dst)) {
      this.active = false;
    }
  }

  tick(ticks: number): void {
    if (this.fighter === null) {
      this.takeOff();
      return;
    }
    const fighter = this.fighter;
    if (!fighter.isActive()) {
      this.active = false;
      return;
    }
    const home = this.resolveHome();
    if (home === null) {
      fighter.delete(false);
      this.mg.displayMessage(
        "events_display.fighter_lost",
        MessageType.UNIT_DESTROYED,
        this.player.id(),
      );
      this.active = false;
      return;
    }

    this.antiAir();
    if (!fighter.isActive()) {
      this.active = false;
      return;
    }

    const config = this.mg.config();
    const maxHealth = config.unitInfo(UnitType.Fighter).maxHealth ?? 1;
    if (!this.repairing && fighter.health() < maxHealth * REPAIR_BELOW) {
      this.repairing = true;
      this.target = null;
    }

    if (this.repairing) {
      if (flyToward(this.mg, fighter, home.tile(), config.fighterSpeed())) {
        fighter.modifyHealth(config.dockedRepairPerTick());
        if (fighter.health() >= maxHealth) {
          this.repairing = false;
        }
      }
      return;
    }

    this.target = this.validTarget(home) ? this.target : this.findTarget(home);
    if (this.target !== null) {
      this.engage(ticks);
      return;
    }
    this.patrol(home);
  }

  private takeOff(): void {
    const spawn = this.player.canBuild(UnitType.Fighter, this.dst);
    if (spawn === false) {
      this.active = false;
      return;
    }
    const home = this.homes().find((h) => h.tile() === spawn);
    this.fighter = this.player.buildUnit(UnitType.Fighter, spawn, {
      targetUnit: home,
    });
  }

  private homes(): Unit[] {
    return [
      ...this.player
        .units(UnitType.MilitaryBase)
        .filter((b) => b.isActive() && !b.isUnderConstruction()),
      ...this.player
        .units(UnitType.AircraftCarrier)
        .filter((c) => c.isActive()),
    ];
  }

  private resolveHome(): Unit | null {
    const fighter = this.fighter!;
    const home = fighter.targetUnit();
    if (home !== undefined && home.isActive() && home.owner() === this.player) {
      return home;
    }
    let best: Unit | null = null;
    let bestDist = Infinity;
    for (const h of this.homes()) {
      if (
        h.type() === UnitType.AircraftCarrier &&
        fightersOn(this.player, h) >= this.mg.config().maxFightersPerCarrier()
      ) {
        continue;
      }
      const d = this.mg.euclideanDistSquared(h.tile(), fighter.tile());
      if (d < bestDist) {
        best = h;
        bestDist = d;
      }
    }
    fighter.setTargetUnit(best ?? undefined);
    return best;
  }

  private validTarget(home: Unit): boolean {
    const t = this.target;
    if (t === null || !t.isActive() || !isEnemyOf(this.player, t.owner())) {
      return false;
    }
    const range = this.mg.config().fighterPatrolRange();
    return this.mg.euclideanDistSquared(home.tile(), t.tile()) <= range * range;
  }

  private findTarget(home: Unit): Unit | null {
    const mg = this.mg;
    const range = mg.config().fighterPatrolRange();
    const range2 = range * range;
    const candidates = mg.nearbyUnits(
      home.tile(),
      range,
      TARGETS,
      ({ unit }) =>
        isUnit(unit) &&
        isEnemyOf(this.player, unit.owner()) &&
        mg.euclideanDistSquared(home.tile(), unit.tile()) <= range2,
    );
    let best: Unit | null = null;
    let bestPriority = Infinity;
    let bestDist = Infinity;
    for (const { unit } of candidates) {
      const priority = TARGETS.indexOf(unit.type());
      const dist = mg.euclideanDistSquared(this.fighter!.tile(), unit.tile());
      if (
        priority < bestPriority ||
        (priority === bestPriority && dist < bestDist)
      ) {
        best = unit;
        bestPriority = priority;
        bestDist = dist;
      }
    }
    return best;
  }

  private engage(ticks: number): void {
    const mg = this.mg;
    const config = mg.config();
    const fighter = this.fighter!;
    const target = this.target!;
    const gun = config.fighterGunRange();
    const dist2 = mg.euclideanDistSquared(fighter.tile(), target.tile());
    if (dist2 > (gun * gun) / 4) {
      flyToward(mg, fighter, target.tile(), config.fighterSpeed());
    } else {
      this.circle(target.tile());
    }
    if (
      ticks - this.lastShot >= config.fighterShotCooldown() &&
      mg.euclideanDistSquared(fighter.tile(), target.tile()) <= gun * gun
    ) {
      this.lastShot = ticks;
      // Tech tree "Mk II" fighters (air level 3) hit half as hard again.
      const hit = this.random.nextInt(250, 401);
      damageUnit(
        target,
        mk2(this.player) ? hit + (hit >> 1) : hit,
        this.player,
      );
      spawnBlastFx(mg, this.player, [target.tile()], 1, ticks + fighter.id());
      if (!target.isActive()) {
        this.target = null;
      }
    }
  }

  /** Small loops around `center` (keeps the plane moving while in combat). */
  private circle(center: TileRef): void {
    const mg = this.mg;
    if (
      this.patrolPoint === null ||
      mg.manhattanDist(this.patrolPoint, this.fighter!.tile()) <= 2
    ) {
      this.patrolPoint = this.randomPointNear(center, 6);
    }
    flyToward(mg, this.fighter!, this.patrolPoint, 3);
  }

  /** Wide, slow orbit around home. */
  private patrol(home: Unit): void {
    const mg = this.mg;
    const config = mg.config();
    const fighter = this.fighter!;
    const r = config.fighterOrbitRadius();
    const [c, s] = ORBIT[this.orbitIndex % ORBIT.length];
    const x = Math.max(
      0,
      Math.min(mg.width() - 1, Math.round(mg.x(home.tile()) + r * c)),
    );
    const y = Math.max(
      0,
      Math.min(mg.height() - 1, Math.round(mg.y(home.tile()) + r * s)),
    );
    if (flyToward(mg, fighter, mg.ref(x, y), config.fighterOrbitSpeed())) {
      this.orbitIndex = (this.orbitIndex + 1) % ORBIT.length;
    }
    // Slow repairs while on patrol.
    fighter.modifyHealth(2);
  }

  private randomPointNear(center: TileRef, radius: number): TileRef {
    const mg = this.mg;
    const x = Math.max(
      0,
      Math.min(
        mg.width() - 1,
        mg.x(center) + this.random.nextInt(-radius, radius + 1),
      ),
    );
    const y = Math.max(
      0,
      Math.min(
        mg.height() - 1,
        mg.y(center) + this.random.nextInt(-radius, radius + 1),
      ),
    );
    return mg.ref(x, y);
  }

  private antiAir(): void {
    const fighter = this.fighter!;
    const config = this.mg.config();
    const sams = this.mg.nearbyUnits(
      fighter.tile(),
      config.samRange(10),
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
    sams.sort((a, b) => a.distSquared - b.distSquared);
    const sam = sams[0].unit;
    sam.launch();
    // Mk II airframes shrug off a third of a SAM hit.
    const dmg = mk2(fighter.owner())
      ? SAM_SHOT_DAMAGE - Math.floor(SAM_SHOT_DAMAGE / 3)
      : SAM_SHOT_DAMAGE;
    fighter.modifyHealth(-dmg, sam.owner());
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
    return FighterExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      random: this.random === undefined ? null : w.random(this.random),
      player: w.player(this.player),
      dst: this.dst,
      fighter: w.unitOrNull(this.fighter),
      target: w.unitOrNull(this.target),
      patrolPoint: this.patrolPoint,
      repairing: this.repairing,
      lastShot: this.lastShot,
      orbitIndex: this.orbitIndex,
    });
  }

  restoreSnapshot(s: FighterState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    if (s.random !== null) this.random = r.random(s.random);
    this.player = r.player(s.player);
    this.dst = s.dst;
    this.fighter = r.unitOrNull(s.fighter);
    this.target = r.unitOrNull(s.target);
    this.patrolPoint = s.patrolPoint;
    this.repairing = s.repairing;
    this.lastShot = s.lastShot;
    this.orbitIndex = s.orbitIndex;
  }
}

const FighterStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  random: zRandom().nullable(),
  player: zPlayerRef(),
  dst: zTile(),
  fighter: zRef().nullable(),
  target: zRef().nullable(),
  patrolPoint: zTile().nullable(),
  repairing: z.boolean(),
  lastShot: zInt(),
  orbitIndex: zInt(),
});
type FighterState = z.infer<typeof FighterStateSchema>;

export const FighterExecutionSnapshot = execSnapshotType({
  name: "Fighter",
  version: 1,
  schema: FighterStateSchema,
  cls: () => FighterExecution,
});
