import { TileRef } from "@openfront/engine-api/game/GameMap";
import { Structures, UnitType } from "@openfront/engine-api/game/GameTypes";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { Game, Player } from "../game/Game";

/**
 * Shared helpers for the Frente Orbital strikes (bombers and the orbital
 * cannon). Everything here is deterministic: it runs on every client.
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
