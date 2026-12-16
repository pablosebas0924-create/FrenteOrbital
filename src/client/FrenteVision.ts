import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { frenteFx, nightLevel } from "./render/FrenteFx";
import { TRAIL_TYPES } from "./render/types";
import type { GameView, PlayerView } from "./view";

/**
 * Mobile units that the dark hides when they are far from you. Warships and
 * aircraft carriers are not among them: big, lit warships stay on the map at
 * night (hiding them read as warships vanishing).
 */
const NIGHT_HIDDEN: ReadonlySet<UnitType> = new Set([
  UnitType.TransportShip,
  UnitType.TradeShip,
  UnitType.Submarine,
  UnitType.Fighter,
  UnitType.CargoPlane,
]);

/** What the hurricane clouds hide: every mobile unit of someone else. */
const STORM_MOBILE: ReadonlySet<UnitType> = new Set([
  ...NIGHT_HIDDEN,
  UnitType.Warship,
  UnitType.AircraftCarrier,
]);

/** How far you see at full daylight and at the deepest night (tiles). */
const NIGHT_VISION = 22;

/**
 * Frente Orbital — fog of war, client side only (it changes what is drawn,
 * never the simulation):
 *  - submarines are only ever drawn for their owner;
 *  - at night, enemy ships and planes far from your territory and units are
 *    hidden;
 *  - inside a hurricane nobody else's ships, planes or saucers show: the
 *    storm's clouds (HurricaneCloudPass) cover it, and their health bars,
 *    lights and wakes must not give them away through the clouds.
 * Returns the ids of the units not to draw.
 */
export function hiddenUnitIds(game: GameView): Set<number> {
  const hidden = new Set<number>();
  const me = game.myPlayer();
  hideInsideHurricanes(game, me, hidden);
  // Spectators see everything, and so does a defeated player who stays to
  // watch: with no land or units left, the dark would hide every ship.
  if (me === null || !me.isAlive()) return hidden;
  const myId = me.smallID();
  const friend = (p: PlayerView) =>
    p === me || p.smallID() === myId || me.isFriendly(p);

  // Submarines: only their owner ever sees them on the map.
  for (const sub of game.units(UnitType.Submarine)) {
    if (sub.owner().smallID() !== myId) hidden.add(sub.id());
  }

  const night = currentNight(game);
  if (night < 0.5) return hidden;
  const range = Math.round(NIGHT_VISION * (1.6 - night));
  const r2 = range * range;
  const samples = territorySamples(range);
  // Our units bucketed in cells of `range` tiles: a unit within `range` of
  // a tile sits in that tile's cell or one of the 8 around it.
  const cell = Math.max(1, range);
  const buckets = new Map<number, number[]>();
  for (const u of game.unitsOwnedBy(me.smallID())) {
    if (!u.isActive()) continue;
    const ux = game.x(u.tile());
    const uy = game.y(u.tile());
    const key = cellKey(Math.floor(ux / cell), Math.floor(uy / cell));
    let list = buckets.get(key);
    if (list === undefined) buckets.set(key, (list = []));
    list.push(ux, uy);
  }
  const near = (x: number, y: number): boolean => {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    for (let by = cy - 1; by <= cy + 1; by++) {
      for (let bx = cx - 1; bx <= cx + 1; bx++) {
        const list = buckets.get(cellKey(bx, by));
        if (list === undefined) continue;
        for (let i = 0; i < list.length; i += 2) {
          const dx = list[i] - x;
          const dy = list[i + 1] - y;
          if (dx * dx + dy * dy <= r2) return true;
        }
      }
    }
    return false;
  };

  for (const u of game.units(...NIGHT_HIDDEN)) {
    if (hidden.has(u.id()) || !u.isActive() || friend(u.owner())) continue;
    const x = game.x(u.tile());
    const y = game.y(u.tile());
    if (seesTerritory(game, me, x, y, samples)) continue;
    if (near(x, y)) continue;
    hidden.add(u.id());
  }
  return hidden;
}

/** Mobile units the hurricane clouds hide (structures are just covered). */
const STORM_HIDDEN: ReadonlySet<UnitType> = new Set([
  ...STORM_MOBILE,
  UnitType.AlienShip,
]);

function hideInsideHurricanes(
  game: GameView,
  me: PlayerView | null,
  hidden: Set<number>,
): void {
  const storms = frenteFx.hurricanes;
  if (storms.length === 0) return;
  for (const u of game.units(...STORM_HIDDEN)) {
    if (!u.isActive() || u.owner().smallID() === me?.smallID()) continue;
    const x = game.x(u.tile());
    const y = game.y(u.tile());
    for (const h of storms) {
      const dx = x - h.x;
      const dy = y - h.y;
      if (dx * dx + dy * dy <= h.radius * h.radius) {
        hidden.add(u.id());
        break;
      }
    }
  }
}

function cellKey(cx: number, cy: number): number {
  // Cells are at most a few thousand across: no collisions.
  return (cy + 1) * 65536 + (cx + 1);
}

/**
 * Offsets sampled around a unit to look for our land: its own tile and
 * rings at a third, two thirds and the whole of `range` (12 points each).
 */
function territorySamples(range: number): number[] {
  const out: number[] = [0, 0];
  for (const r of [range / 3, (range * 2) / 3, range]) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      out.push(Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r));
    }
  }
  return out;
}

/**
 * Ids of the active units that leave a wake on the map, into `out`, minus
 * the ones the fog hides: a wake moving across the sea on its own would
 * give the ship away (and looks like an invisible ship).
 */
export function trailUnitIds(
  units: Iterable<{ id(): number; type(): UnitType; isActive(): boolean }>,
  hidden: ReadonlySet<number>,
  out: number[],
): number[] {
  out.length = 0;
  for (const u of units) {
    if (u.isActive() && TRAIL_TYPES.has(u.type()) && !hidden.has(u.id())) {
      out.push(u.id());
    }
  }
  return out;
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
  x: number,
  y: number,
  samples: number[],
): boolean {
  const id = me.smallID();
  for (let i = 0; i < samples.length; i += 2) {
    const tx = x + samples[i];
    const ty = y + samples[i + 1];
    if (!game.isValidCoord(tx, ty)) continue;
    if (game.ownerID(game.ref(tx, ty)) === id) return true;
  }
  return false;
}
