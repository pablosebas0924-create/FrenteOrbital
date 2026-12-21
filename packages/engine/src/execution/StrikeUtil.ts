import { TileRef } from "@openfront/engine-api/game/GameMap";
import { Structures, UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  FrenteEventKind,
  GameUpdateType,
} from "@openfront/engine-api/game/GameUpdates";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { Game, Player, Unit } from "../game/Game";

/**
 * Shared helpers for the Frente Orbital weapons (fighters, carriers and the
 * railgun). Everything here is deterministic: it runs on every client.
 */

/** Tiles within `radius` of `center`, skipping impassable terrain. */
export function tilesInRadius(
  mg: Game,
  center: TileRef,
  radius: number,
): TileRef[] {
  const cx = mg.x(center);
  const cy = mg.y(center);
  const r2 = radius * radius;
  const out: TileRef[] = [];
  const x0 = Math.max(0, cx - radius);
  const y0 = Math.max(0, cy - radius);
  const x1 = Math.min(mg.width() - 1, cx + radius);
  const y1 = Math.min(mg.height() - 1, cy + radius);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > r2) continue;
      const t = mg.ref(x, y);
      if (mg.isImpassable(t)) continue;
      out.push(t);
    }
  }
  return out;
}

/** True when `attacker` may hurt what `other` owns. */
export function isEnemyOf(attacker: Player, other: Player): boolean {
  return other !== attacker && !attacker.isFriendly(other, true);
}

/** Units a strike can hit (structures and ships, never projectiles). */
export const STRIKE_TARGET_TYPES: readonly UnitType[] = [
  ...Structures.types,
  UnitType.Warship,
  UnitType.TransportShip,
  UnitType.TradeShip,
  UnitType.Train,
];

/**
 * Small explosions for the client's FX: spawn throw-away shells that land
 * immediately (the renderer draws a mini explosion for a shell that reached
 * its target).
 */
export function spawnBlastFx(
  mg: Game,
  owner: Player,
  tiles: TileRef[],
  count: number,
  seed: number,
): void {
  if (tiles.length === 0) return;
  const rand = new PseudoRandom(seed);
  for (let i = 0; i < count; i++) {
    const tile = tiles[rand.nextInt(0, tiles.length)];
    const shell = owner.buildUnit(UnitType.Shell, tile, {}, true);
    shell.setReachedTarget();
    shell.delete(false);
  }
}

/**
 * True while `tile` sits inside a fresh electromagnetic zone left by the
 * railgun: nobody can conquer (and so build on) it until the zone fades.
 */
export function isEMLocked(mg: Game, tile: TileRef): boolean {
  const outer = mg.config().railgunMagnitude().outer;
  return mg.anyUnitNearby(tile, outer, [UnitType.EMField], (field) => {
    const r = emFieldRadius(mg, field);
    return mg.euclideanDistSquared(tile, field.tile()) <= r * r;
  });
}

/** Current radius of a (shrinking) EM zone, from its remaining health. */
export function emFieldRadius(mg: Game, field: Unit): number {
  const outer = mg.config().railgunMagnitude().outer;
  const max = mg.config().unitInfo(UnitType.EMField).maxHealth ?? 1000;
  return (outer * field.health()) / max;
}

/**
 * Moves `unit` up to `speed` tiles toward `goal`; true once there. Planes
 * fly at half speed inside a storm (railgun slugs pass `slowedByStorms`
 * false).
 */
export function flyToward(
  mg: Game,
  unit: { tile(): TileRef; move(t: TileRef): void },
  goal: TileRef,
  speed: number,
  slowedByStorms = true,
): boolean {
  if (slowedByStorms && mg.frenteWeather()?.inStorm(unit.tile())) {
    speed = Math.max(1, Math.floor(speed / 2));
  }
  const x = mg.x(unit.tile());
  const y = mg.y(unit.tile());
  const dx = mg.x(goal) - x;
  const dy = mg.y(goal) - y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist <= speed) {
    if (unit.tile() !== goal) unit.move(goal);
    return true;
  }
  const nx = Math.round(x + (dx / dist) * speed);
  const ny = Math.round(y + (dy / dist) * speed);
  unit.move(mg.ref(nx, ny));
  return false;
}

/** Hurts a unit; units without a health bar are destroyed outright. */
export function damageUnit(unit: Unit, amount: number, attacker: Player): void {
  if (unit.hasHealth()) {
    unit.modifyHealth(-amount, attacker);
  } else {
    unit.delete(true, attacker);
  }
}

/**
 * Frente Orbital: trade gold between two different allied (or teammate)
 * players gets alliedTradeBonusPercent extra.
 */
export function alliedTradeGold(
  mg: Game,
  a: Player,
  b: Player,
  gold: bigint,
): bigint {
  if (a === b || !(a.isAlliedWith(b) || a.isOnSameTeam(b))) return gold;
  return (gold * BigInt(100 + mg.config().alliedTradeBonusPercent())) / 100n;
}

/** Announces something in every player's battle feed. */
export function frenteEvent(
  mg: Game,
  kind: FrenteEventKind,
  player: Player | null,
  other: Player | null = null,
  tile: TileRef | null = null,
  label: string | null = null,
  points?: number[],
): void {
  mg.addUpdate({
    type: GameUpdateType.FrenteEvent,
    kind,
    player: player?.smallID() ?? null,
    other: other?.smallID() ?? null,
    tile,
    label,
    ...(points !== undefined ? { points } : {}),
  });
}

/**
 * The finished pulse shield whose zone covers `tile`, if any. With a
 * `shooter`, only shields of other, non-teammate nations count (a nation's
 * shields never stop its own slugs).
 */
export function shieldOver(
  mg: Game,
  tile: TileRef,
  shooter?: Player,
): Unit | null {
  const config = mg.config();
  const maxRange = config.pulseShieldRange(config.maxStructureLevel());
  let best: Unit | null = null;
  let bestD2 = Infinity;
  for (const { unit, distSquared } of mg.nearbyUnits(
    tile,
    maxRange,
    UnitType.PulseShield,
  )) {
    if (!unit.isActive() || unit.isUnderConstruction()) continue;
    const owner = unit.owner();
    if (
      shooter !== undefined &&
      (owner === shooter || shooter.isOnSameTeam(owner))
    ) {
      continue;
    }
    const r = config.pulseShieldRange(unit.level());
    if (distSquared > r * r) continue;
    // The strongest shield answers; between equals, the nearest.
    const more = best === null ? 1 : unit.level() - best.level();
    if (more < 0 || (more === 0 && distSquared >= bestD2)) continue;
    best = unit;
    bestD2 = distSquared;
  }
  return best;
}
