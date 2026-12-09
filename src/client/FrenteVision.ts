import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { nightLevel } from "./render/FrenteFx";
import type { GameView, PlayerView } from "./view";

/** What spots a submerged submarine (same as SubmarineExecution). */
const SPOTTERS = [
  UnitType.Warship,
  UnitType.AircraftCarrier,
  UnitType.SAMLauncher,
] as const;

/** Mobile units that the dark hides when they are far from you. */
const NIGHT_HIDDEN: ReadonlySet<UnitType> = new Set([
  UnitType.TransportShip,
  UnitType.TradeShip,
  UnitType.Warship,
  UnitType.AircraftCarrier,
  UnitType.Submarine,
  UnitType.Fighter,
  UnitType.CargoPlane,
]);

/** How far you see at full daylight and at the deepest night (tiles). */
const NIGHT_VISION = 22;

/**
 * Frente Orbital — fog of war, client side only (it changes what is drawn,
 * never the simulation):
 *  - enemy submarines are hidden while submerged, unless one of your (or an
 *    ally's) warships, carriers or SAM radars is close;
 *  - at night, enemy ships and planes far from your territory and units are
 *    hidden.
 * Returns the ids of the units not to draw.
 */
export function hiddenUnitIds(game: GameView): Set<number> {
  const hidden = new Set<number>();
  const me = game.myPlayer();
  if (me === null) return hidden; // spectators see everything
  const friend = (p: PlayerView) => p === me || me.isFriendly(p);

  const spotRange = game.config().submarineSpotRange();
  const spotters = game
    .units(...SPOTTERS)
    .filter((u) => u.isActive() && friend(u.owner()));
  const near = (tile: number, list: { tile(): number }[], range: number) => {
    const x = game.x(tile);
    const y = game.y(tile);
    const r2 = range * range;
    return list.some((u) => {
      const dx = game.x(u.tile()) - x;
      const dy = game.y(u.tile()) - y;
      return dx * dx + dy * dy <= r2;
    });
  };

  for (const sub of game.units(UnitType.Submarine)) {
    if (!sub.isActive() || friend(sub.owner()) || sub.reachedTarget()) continue;
    if (!near(sub.tile(), spotters, spotRange)) hidden.add(sub.id());
  }

  const night = currentNight(game);
  if (night < 0.5) return hidden;
  const range = Math.round(NIGHT_VISION * (1.6 - night));
  const mine = game.unitsOwnedBy(me.smallID()).filter((u) => u.isActive());
  for (const u of game.units(...NIGHT_HIDDEN)) {
    if (hidden.has(u.id()) || !u.isActive() || friend(u.owner())) continue;
    if (seesTerritory(game, me, u.tile(), range)) continue;
    if (near(u.tile(), mine, range)) continue;
    hidden.add(u.id());
  }
  return hidden;
}

/** Night level now, from the lobby's day/night settings (0 when off). */
export function currentNight(game: GameView): number {
  const dn = game.config().gameConfig().dayNight;
  // On by default; the lobby can turn it off.
  if (dn?.enabled === false) return 0;
  return nightLevel(
    game.ticksSinceStart(),
    dn?.dayMinutes ?? 8,
    dn?.nightMinutes ?? 4,
  );
}

/** Whether any of `me`'s land lies within `range` of the tile (sampled). */
function seesTerritory(
  game: GameView,
  me: PlayerView,
  tile: number,
  range: number,
): boolean {
  const id = me.smallID();
  const x = game.x(tile);
  const y = game.y(tile);
  for (const r of [0, range / 3, (range * 2) / 3, range]) {
    const steps = r === 0 ? 1 : 12;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const tx = Math.round(x + Math.cos(a) * r);
      const ty = Math.round(y + Math.sin(a) * r);
      if (!game.isValidCoord(tx, ty)) continue;
      if (game.ownerID(game.ref(tx, ty)) === id) return true;
    }
  }
  return false;
}
