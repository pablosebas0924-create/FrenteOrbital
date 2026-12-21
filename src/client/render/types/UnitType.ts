/**
 * Canonical unit type string constants.
 *
 * These match the strings the upstream game sends in UnitEventUpdate.unitType.
 * Use these instead of raw string literals to prevent typos and enable
 * find-all-references.
 */

// ---------------------------------------------------------------------------
// Individual unit type constants
// ---------------------------------------------------------------------------

// Mobile units
export const UT_TRANSPORT = "Transport" as const;
export const UT_TRADE_SHIP = "Trade Ship" as const;
export const UT_WARSHIP = "Warship" as const;
export const UT_ATOM_BOMB = "Atom Bomb" as const;
export const UT_HYDROGEN_BOMB = "Hydrogen Bomb" as const;
export const UT_MIRV = "MIRV" as const;
export const UT_SAM_MISSILE = "SAMMissile" as const;
export const UT_SHELL = "Shell" as const;
export const UT_MIRV_WARHEAD = "MIRV Warhead" as const;
export const UT_TRAIN = "Train" as const;
export const UT_CARGO_PLANE = "Cargo Plane" as const;
export const UT_FIGHTER = "Fighter" as const;
export const UT_AIRCRAFT_CARRIER = "Aircraft Carrier" as const;
export const UT_RAILGUN_SHOT = "Railgun Shot" as const;
export const UT_EM_FIELD = "EM Field" as const;
export const UT_SUBMARINE = "Submarine" as const;
export const UT_ALIEN_SHIP = "Alien Ship" as const;

// Structures
export const UT_CITY = "City" as const;
export const UT_PORT = "Port" as const;
export const UT_FACTORY = "Factory" as const;
export const UT_DEFENSE_POST = "Defense Post" as const;
export const UT_SAM_LAUNCHER = "SAM Launcher" as const;
export const UT_MISSILE_SILO = "Missile Silo" as const;
export const UT_AIRPORT = "Airport" as const;
export const UT_MILITARY_BASE = "Military Base" as const;
export const UT_RAILGUN = "Railgun" as const;
export const UT_PULSE_SHIELD = "Pulse Shield" as const;
// Only the aliens build these
export const UT_ALIEN_NEST = "Alien Nest" as const;
export const UT_ALIEN_INCUBATOR = "Alien Incubator" as const;
export const UT_ALIEN_EXTRACTOR = "Alien Extractor" as const;
export const UT_ALIEN_TOWER = "Alien Tower" as const;
export const UT_ALIEN_GENERATOR = "Alien Shield Generator" as const;
export const UT_ALIEN_BEACON = "Alien Beacon" as const;

// ---------------------------------------------------------------------------
// Derived sets
// ---------------------------------------------------------------------------

/** The buildings of the aliens' colonies. */
export const ALIEN_STRUCTURE_TYPES: ReadonlySet<string> = new Set([
  UT_ALIEN_NEST,
  UT_ALIEN_INCUBATOR,
  UT_ALIEN_EXTRACTOR,
  UT_ALIEN_TOWER,
  UT_ALIEN_GENERATOR,
  UT_ALIEN_BEACON,
]);

export const STRUCTURE_TYPES: ReadonlySet<string> = new Set([
  ...ALIEN_STRUCTURE_TYPES,
  UT_CITY,
  UT_PORT,
  UT_FACTORY,
  UT_DEFENSE_POST,
  UT_SAM_LAUNCHER,
  UT_MISSILE_SILO,
  UT_AIRPORT,
  UT_MILITARY_BASE,
  UT_RAILGUN,
  UT_PULSE_SHIELD,
]);

export const NUKE_TYPES: ReadonlySet<string> = new Set([
  UT_ATOM_BOMB,
  UT_HYDROGEN_BOMB,
  UT_MIRV,
]);

/** Nuke types whose rendered position is interpolated lastPos→pos each render
 *  frame (UnitPass). Their trails stamp only up to lastPos so the tail never
 *  leads the smoothly-moving missile. */
export const SMOOTHED_NUKE_TYPES: ReadonlySet<string> = new Set([
  UT_ATOM_BOMB,
  UT_HYDROGEN_BOMB,
  UT_MIRV,
  UT_MIRV_WARHEAD,
]);

/** Units that leave a trail on the map (TrailManager). */
export const TRAIL_TYPES: ReadonlySet<string> = new Set([
  UT_TRANSPORT,
  UT_ATOM_BOMB,
  UT_HYDROGEN_BOMB,
  UT_MIRV,
  UT_MIRV_WARHEAD,
]);

/** Blast radii (in tiles) matching upstream DefaultConfig.nukeMagnitudes(). */
export const NUKE_MAGNITUDES: Readonly<
  Record<string, { inner: number; outer: number }>
> = {
  [UT_ATOM_BOMB]: { inner: 12, outer: 30 },
  [UT_HYDROGEN_BOMB]: { inner: 80, outer: 100 },
  [UT_MIRV_WARHEAD]: { inner: 12, outer: 18 },
  // Frente Orbital: must match Config.railgunMagnitude()
  [UT_RAILGUN_SHOT]: { inner: 70, outer: 87 },
  [UT_EM_FIELD]: { inner: 70, outer: 87 },
};

// ---------------------------------------------------------------------------
// Ordered lists (atlas column order — used by GPU passes + header)
// ---------------------------------------------------------------------------

/** All unit type strings in the canonical order used by RendererConfig.unitTypes. */
export const ALL_UNIT_TYPES = [
  UT_TRANSPORT,
  UT_TRADE_SHIP,
  UT_WARSHIP,
  UT_ATOM_BOMB,
  UT_HYDROGEN_BOMB,
  UT_MIRV,
  UT_SAM_MISSILE,
  UT_SHELL,
  UT_MIRV_WARHEAD,
  UT_CITY,
  UT_PORT,
  UT_FACTORY,
  UT_DEFENSE_POST,
  UT_SAM_LAUNCHER,
  UT_MISSILE_SILO,
  UT_TRAIN,
  UT_AIRPORT,
  UT_CARGO_PLANE,
  UT_FIGHTER,
  UT_MILITARY_BASE,
  UT_AIRCRAFT_CARRIER,
  UT_RAILGUN,
  UT_RAILGUN_SHOT,
  UT_EM_FIELD,
  UT_PULSE_SHIELD,
  UT_SUBMARINE,
  UT_ALIEN_SHIP,
] as const;
