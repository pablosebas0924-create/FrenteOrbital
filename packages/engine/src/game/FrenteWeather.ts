import { TileRef } from "@openfront/engine-api/game/GameMap";

/**
 * Frente Orbital — the weather and economy that random events change
 * (see RandomEventsExecution, which owns and snapshots this state). Other
 * executions only read it: ships and planes inside a storm move at half
 * speed, and a nation in an economic crisis earns less gold.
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

export interface Crisis {
  /** Small ID of the nation. */
  player: number;
  endTick: number;
}

export class FrenteWeather {
  storms: Storm[] = [];
  crises: Crisis[] = [];

  constructor(
    private readonly xOf: (t: TileRef) => number,
    private readonly yOf: (t: TileRef) => number,
  ) {}

  /** True when a ship or plane at `tile` is inside a storm. */
  inStorm(tile: TileRef): boolean {
    if (this.storms.length === 0) return false;
    const x = this.xOf(tile);
    const y = this.yOf(tile);
    for (const s of this.storms) {
      const dx = x - s.x;
      const dy = y - s.y;
      if (dx * dx + dy * dy <= s.radius * s.radius) return true;
    }
    return false;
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
