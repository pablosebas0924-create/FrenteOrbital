import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  MessageType,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import type { Game, Player, Unit } from "./Game";
import {
  bumpTraversalGeneration,
  tileTraversalScratch,
} from "./TileTraversalScratch";

/**
 * Frente Orbital — where ships enter the water.
 *
 * A port stands on a shore tile, which is land, so a ship never starts on the
 * port itself but on navigable water near it: joined to the port by water,
 * with room around it for the hull, on the water body it has to sail.
 */

/** Tiles of open water around a ship: what it wants and what it can do with. */
interface Room {
  want: number;
  need: number;
}

const ROOM: Partial<Record<UnitType, Room>> = {
  [UnitType.TransportShip]: { want: 2, need: 0 },
  [UnitType.TradeShip]: { want: 3, need: 1 },
  [UnitType.Warship]: { want: 4, need: 1 },
  [UnitType.Submarine]: { want: 4, need: 1 },
  [UnitType.AircraftCarrier]: { want: 6, need: 2 },
};

/** Steps from the port within which it is worth looking for more room. */
const NEAR = 40;
/** How far a port's own water can be from its tile. */
const QUAY = 3;
/**
 * Water cut off from the ocean and smaller than this is a lake; a bigger one
 * (the Caspian, a sea the map's edge closes) is a sea of its own.
 */
const SEA_TILES = 20_000;

/** Free water around `tile`, up to `most` tiles; -1 on land. */
export function openWater(game: Game, tile: TileRef, most: number): number {
  if (!game.isWater(tile)) return -1;
  const x = game.x(tile);
  const y = game.y(tile);
  for (let r = 1; r <= most; r++) {
    for (let i = -r; i <= r; i++) {
      // The ring's four sides, corners left off so it is round-ish.
      const corner = r > 1 && (i === -r || i === r);
      if (corner) continue;
      for (const [dx, dy] of [
        [i, -r],
        [i, r],
        [-r, i],
        [r, i],
      ]) {
        if (!game.isValidCoord(x + dx, y + dy)) continue;
        if (!game.isWater(game.ref(x + dx, y + dy))) return r - 1;
      }
    }
  }
  return most;
}

/** Is this water part of the sea, and not an isolated lake? */
export function isSea(game: Game, tile: TileRef): boolean {
  if (game.isOcean(tile)) return true;
  const size = game.getWaterComponentSize(tile);
  // 0: a test game without the water graph, which can't tell.
  return size === 0 || (size !== null && size >= SEA_TILES);
}

interface Cache {
  water: number;
  graph: number;
  spots: Map<string, TileRef | null>;
}
const caches = new WeakMap<Game, Cache>();

/**
 * The navigable tile closest by water to `from` with room for a `type`, on
 * water body `component`, or null. Within NEAR steps the roomiest wins; past
 * that, the first that will do.
 */
export function navigableWaterNear(
  game: Game,
  from: TileRef,
  type: UnitType,
  component: number | null,
): TileRef | null {
  const water = game.map().waterVersion();
  const graph = game.waterGraphVersion();
  let cache = caches.get(game);
  if (cache?.water !== water || cache.graph !== graph) {
    cache = { water, graph, spots: new Map() };
    caches.set(game, cache);
  }
  const key = `${from},${type},${component}`;
  const known = cache.spots.get(key);
  if (known !== undefined) return known;
  const spot = search(game, from, ROOM[type]!, component);
  cache.spots.set(key, spot);
  return spot;
}

function search(
  game: Game,
  from: TileRef,
  room: Room,
  component: number | null,
): TileRef | null {
  const scratch = tileTraversalScratch(game);
  const gen = bumpTraversalGeneration(scratch);
  const visited = scratch.visited;
  let ring: TileRef[] = [];
  const x0 = game.x(from);
  const y0 = game.y(from);
  for (let d = 0; d <= QUAY && ring.length === 0; d++) {
    for (let dy = -d; dy <= d; dy++) {
      for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        if (!game.isValidCoord(x0 + dx, y0 + dy)) continue;
        const t = game.ref(x0 + dx, y0 + dy);
        if (!game.isWater(t)) continue;
        if (component !== null && game.getWaterComponent(t) !== component) {
          continue;
        }
        visited[t] = gen;
        ring.push(t);
      }
    }
  }
  let best: TileRef | null = null;
  let bestRoom = -1;
  for (let step = 0; ring.length > 0; step++) {
    if (step > NEAR && best !== null) break;
    const next: TileRef[] = [];
    for (const t of ring) {
      const free = openWater(game, t, room.want);
      if (free >= room.need && free > bestRoom) {
        best = t;
        bestRoom = free;
        if (free === room.want) return best;
      }
      game.forEachNeighbor(t, (n) => {
        if (visited[n] === gen || !game.isWater(n)) return;
        visited[n] = gen;
        next.push(n);
      });
    }
    ring = next;
  }
  return best;
}

/** Where a naval unit bound for `tile` leaves port, or false. */
export function navalSpawn(
  game: Game,
  player: Player,
  type: UnitType,
  tile: TileRef,
): TileRef | false {
  if (!game.isWater(tile) || !isSea(game, tile)) return false;
  const component = game.getWaterComponent(tile);
  if (component === null) return false;
  const ports = usablePorts(player)
    .filter((p) => game.hasWaterComponent(p.tile(), component))
    .map((p) => ({ p, d: game.manhattanDist(p.tile(), tile) }))
    .sort((a, b) => a.d - b.d);
  for (const { p } of ports) {
    const spot = navigableWaterNear(game, p.tile(), type, component);
    if (spot !== null) return spot;
  }
  return false;
}

/** The seas a port gives onto (not the lakes). */
export function seasOf(game: Game, port: TileRef): Set<number> {
  const seas = new Set<number>();
  game.forEachNeighbor(port, (n) => {
    if (!game.isWater(n) || !isSea(game, n)) return;
    const c = game.getWaterComponent(n);
    if (c !== null) seas.add(c);
  });
  return seas;
}

/** Where a trade ship leaves `port`, bound for `dst` if given, or false. */
export function tradeShipSpawn(
  game: Game,
  port: TileRef,
  dst?: TileRef,
): TileRef | false {
  for (const sea of seasOf(game, port)) {
    if (dst !== undefined && !game.hasWaterComponent(dst, sea)) continue;
    const spot = navigableWaterNear(game, port, UnitType.TradeShip, sea);
    if (spot !== null) return spot;
  }
  return false;
}

/** How much of its route a landing boat may skip to start in open water. */
const LAUNCH_STEPS = 12;

/**
 * Where a landing boat starts on its route from the shore: the first stretch
 * of water with room for it, or else the roomiest. A route is planned on
 * a coarser map, so in a narrow one no tile of it may be water: then it is
 * the water by the shore.
 */
export function launchTile(
  game: Game,
  route: ArrayLike<TileRef>,
): TileRef | null {
  const { want } = ROOM[UnitType.TransportShip]!;
  let best: TileRef | null = null;
  let bestRoom = -1;
  // The route's last tile is the beach it lands on.
  const end = route.length - 1;
  for (let i = 0; i < end; i++) {
    if (i > LAUNCH_STEPS && best !== null) break;
    const free = openWater(game, route[i], want);
    if (free <= bestRoom) continue;
    best = route[i];
    bestRoom = free;
    if (free === want) break;
  }
  if (best !== null || route.length === 0) return best;
  return navigableWaterNear(game, route[0], UnitType.TransportShip, null);
}

function usablePorts(player: Player): Unit[] {
  return player
    .units(UnitType.Port)
    .filter((p) => p.isActive() && !p.isUnderConstruction());
}

/** Tell a person their ship has no water to start from (and isn't charged). */
export function warnNoWater(game: Game, player: Player): void {
  if (player.type() !== PlayerType.Human) return;
  game.displayMessage(
    "events_display.no_water_for_ship",
    MessageType.ATTACK_FAILED,
    player.id(),
  );
}

/** Ships the player orders, that leave from a port. */
export function isPortShip(type: UnitType): boolean {
  return (
    type === UnitType.Warship ||
    type === UnitType.Submarine ||
    type === UnitType.AircraftCarrier
  );
}

/** Is water what a ship for `tile` lacks? (With no port, that comes first.) */
export function noWaterFor(
  game: Game,
  player: Player,
  type: UnitType,
  tile: TileRef,
): boolean {
  return (
    usablePorts(player).length > 0 &&
    navalSpawn(game, player, type, tile) === false
  );
}

export function warnIfNoWater(
  game: Game,
  player: Player,
  type: UnitType,
  tile: TileRef,
): void {
  if (noWaterFor(game, player, type, tile)) warnNoWater(game, player);
}
