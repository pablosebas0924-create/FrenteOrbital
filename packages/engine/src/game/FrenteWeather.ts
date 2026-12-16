import { TileRef } from "@openfront/engine-api/game/GameMap";
import { TerrainType } from "@openfront/engine-api/game/GameTypes";

/**
 * Frente Orbital — the natural phenomena and economy that random events
 * change (see RandomEventsExecution, which owns and snapshots this state).
 * Other executions only read it:
 *  - ships and planes inside a storm or hurricane move at half speed;
 *  - land inside a wildfire or a hurricane that made landfall is slow to
 *    conquer;
 *  - planes can't fly through a volcano's ash cloud;
 *  - a nation in an economic crisis earns less gold.
 *
 * Everything is integers, so every client computes the same thing.
 */
export interface Storm {
  id: number;
  x: number;
  y: number;
  radius: number;
  /** Direction it drifts in, each -1, 0 or 1. */
  dx: number;
  dy: number;
  endTick: number;
}

/** A wildfire: burns the vegetation (plains, highland) inside `radius`. */
export interface Wildfire {
  id: number;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  endTick: number;
}

/**
 * A hurricane: born at sea, it drifts, strengthens to a peak and weakens.
 * `strength` is 0–100 (more with stronger phenomena); its radius follows.
 */
export interface Hurricane {
  id: number;
  x: number;
  y: number;
  radius: number;
  strength: number;
  peak: number;
  dx: number;
  dy: number;
  startTick: number;
  endTick: number;
  /** Already announced reaching land. */
  landfall: boolean;
  /** Its landfall on the current heading has been forecast. */
  warned?: boolean;
}

/** A volcano's ash cloud: no plane can fly inside it. */
export interface AshCloud {
  id: number;
  x: number;
  y: number;
  radius: number;
  endTick: number;
}

export interface Crisis {
  /** Small ID of the nation. */
  player: number;
  endTick: number;
}

function inside(
  x: number,
  y: number,
  c: { x: number; y: number; radius: number },
): boolean {
  const dx = x - c.x;
  const dy = y - c.y;
  return dx * dx + dy * dy <= c.radius * c.radius;
}

export class FrenteWeather {
  storms: Storm[] = [];
  /** Mars: storms are dust storms and slow the conquest of the land too. */
  dustStorms = false;
  fires: Wildfire[] = [];
  hurricanes: Hurricane[] = [];
  ash: AshCloud[] = [];
  crises: Crisis[] = [];

  constructor(
    private readonly xOf: (t: TileRef) => number,
    private readonly yOf: (t: TileRef) => number,
    private readonly terrainOf: (t: TileRef) => TerrainType = () =>
      TerrainType.Plains,
    private readonly isLandAt: (t: TileRef) => boolean = () => true,
  ) {}

  /** True when a ship or plane at `tile` is inside a storm or hurricane. */
  inStorm(tile: TileRef): boolean {
    if (this.storms.length === 0 && this.hurricanes.length === 0) return false;
    const x = this.xOf(tile);
    const y = this.yOf(tile);
    return (
      this.storms.some((s) => inside(x, y, s)) ||
      this.hurricanes.some((h) => inside(x, y, h))
    );
  }

  /** The hurricane over `tile`, if any. */
  hurricaneAt(tile: TileRef): Hurricane | null {
    if (this.hurricanes.length === 0) return null;
    const x = this.xOf(tile);
    const y = this.yOf(tile);
    return this.hurricanes.find((h) => inside(x, y, h)) ?? null;
  }

  /** Vegetation on fire at `tile` (plains and highland burn). */
  burning(tile: TileRef): boolean {
    if (this.fires.length === 0) return false;
    const terrain = this.terrainOf(tile);
    if (terrain !== TerrainType.Plains && terrain !== TerrainType.Highland) {
      return false;
    }
    const x = this.xOf(tile);
    const y = this.yOf(tile);
    return this.fires.some((f) => inside(x, y, f));
  }

  /**
   * Land that is slow to conquer: burning, battered by a hurricane, or
   * (on Mars) under a dust storm.
   */
  slowsExpansion(tile: TileRef): boolean {
    if (this.burning(tile)) return true;
    if (
      this.dustStorms &&
      this.storms.length > 0 &&
      this.storms.some((st) => inside(this.xOf(tile), this.yOf(tile), st))
    ) {
      return true;
    }
    return this.isLandAt(tile) && this.hurricaneAt(tile) !== null;
  }

  /** Inside a volcano's ash cloud (no flying). */
  inAsh(tile: TileRef): boolean {
    if (this.ash.length === 0) return false;
    const x = this.xOf(tile);
    const y = this.yOf(tile);
    return this.ash.some((a) => inside(x, y, a));
  }

  /** Whether the nation with this small ID is in an economic crisis. */
  inCrisis(smallID: number): boolean {
    return this.crises.some((c) => c.player === smallID);
  }
}

/**
 * A unit slowed by a storm only moves on even ticks. Returns true when the
 * unit at `tile` should skip moving this tick.
 */
export function stormHoldsBack(
  weather: FrenteWeather | null,
  tile: TileRef,
  ticks: number,
): boolean {
  return weather !== null && ticks % 2 === 1 && weather.inStorm(tile);
}
