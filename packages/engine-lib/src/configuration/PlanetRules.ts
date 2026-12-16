import { type Planet, planetOf } from "@openfront/engine-api/game/FrenteMaps";

/**
 * Frente Orbital — what changes from one world to another. The Earth maps
 * keep the usual rules; the Moon and Mars (both still in testing) have
 * their own physics and economy. Multipliers are in percent so the
 * simulation stays in integer-friendly numbers.
 *
 *  - Moon: a sixth of Earth's gravity, no air, no seas. Troops bound across
 *    the ground (attacks advance 30 % faster) and planes and missiles fly
 *    half again as fast. Everyone lives in sealed bases: the land supports
 *    fewer troops (60 %), they grow slower (85 %), but each city (a pressurised
 *    dome) holds 60 % more. Helium-3 mined from the regolith pays 30 % more
 *    gold. No weather at all; instead meteors strike unannounced by any
 *    atmosphere, and moonquakes shake the bases.
 *  - Mars: about a third of Earth's gravity and a thin, dusty air. Attacks
 *    advance 15 % faster and planes and missiles fly 20 % faster. The land
 *    supports 80 % of the troops, growing at 90 %; cities hold 30 % more and
 *    mining pays 10 % more gold. Dust storms sweep across the land (slowing
 *    planes and the conquest of the ground they cover), now and then a great
 *    planet-wide one, and marsquakes and the odd meteor.
 */
export interface PlanetRules {
  planet: Planet;
  /** Cost of taking a tile, percent (lower is faster). */
  attackCostPercent: number;
  /** Speed of planes and missiles, percent. */
  flightSpeedPercent: number;
  /** Troops the land supports, percent. */
  troopCapPercent: number;
  /** Troop growth, percent. */
  troopGrowthPercent: number;
  /** Troops each city level adds, percent. */
  cityTroopsPercent: number;
  /** Gold income, percent. */
  goldPercent: number;
}

const RULES: Record<Planet, PlanetRules> = {
  earth: {
    planet: "earth",
    attackCostPercent: 100,
    flightSpeedPercent: 100,
    troopCapPercent: 100,
    troopGrowthPercent: 100,
    cityTroopsPercent: 100,
    goldPercent: 100,
  },
  moon: {
    planet: "moon",
    attackCostPercent: 70,
    flightSpeedPercent: 150,
    troopCapPercent: 60,
    troopGrowthPercent: 85,
    cityTroopsPercent: 160,
    goldPercent: 130,
  },
  mars: {
    planet: "mars",
    attackCostPercent: 85,
    flightSpeedPercent: 120,
    troopCapPercent: 80,
    troopGrowthPercent: 90,
    cityTroopsPercent: 130,
    goldPercent: 110,
  },
};

/** The rules of the world a map is on. */
export function planetRules(map: string): PlanetRules {
  return RULES[planetOf(map)];
}

/**
 * `value` times `percent` / 100 — exactly `value` at 100 %, so the Earth's
 * numbers (and its replays) stay bit for bit what they were.
 */
export function percentOf(value: number, percent: number): number {
  return percent === 100 ? value : (value * percent) / 100;
}

/** `value` scaled by `percent`, rounded, never below `min`. */
export function scaled(value: number, percent: number, min = 1): number {
  return Math.max(min, Math.round((value * percent) / 100));
}
