import { UnitType } from "@openfront/engine-api/game/GameTypes";

/**
 * Frente Orbital — the technology tree. Gold buys research in five branches;
 * each level takes a while and unlocks what it lists. With the tree on
 * (GameConfig.techTree), the strongest weapons aren't there from the start.
 * Shared by the engine (rules) and the client (the tree screen). MIRVs are
 * not researched: owning a submarine (naval level 2) unlocks them.
 */
export type TechBranch = "naval" | "air" | "nuclear" | "energy" | "civil";

export const TECH_BRANCHES: readonly TechBranch[] = [
  "naval",
  "air",
  "nuclear",
  "energy",
  "civil",
];

/**
 * Improvements a level brings instead of new units:
 *  - fighter_mk2: fighters hit harder and last longer;
 *  - seismic: earthquakes, hurricanes and tsunamis do half the damage to
 *    your structures and ports;
 *  - relief: economic crises cut half as much of your income.
 */
export type TechUpgrade = "fighter_mk2" | "seismic" | "relief";

export interface TechLevel {
  /** Translation key suffix of the level (frente.tech.<key>). */
  key: string;
  cost: bigint;
  /** Research time in ticks (10 per second). */
  ticks: number;
  /** Units this level unlocks (empty: an upgrade, see `upgrade`). */
  unlocks: readonly UnitType[];
  /** An improvement rather than new units. */
  upgrade?: TechUpgrade;
}

export const TECH_TREE: Record<TechBranch, readonly TechLevel[]> = {
  naval: [
    { key: "naval_1", cost: 250_000n, ticks: 400, unlocks: [UnitType.Warship] },
    {
      key: "naval_2",
      cost: 1_500_000n,
      ticks: 900,
      unlocks: [UnitType.Submarine],
    },
    {
      key: "naval_3",
      cost: 4_000_000n,
      ticks: 1500,
      unlocks: [UnitType.AircraftCarrier],
    },
  ],
  air: [
    {
      key: "air_1",
      cost: 300_000n,
      ticks: 400,
      unlocks: [UnitType.Airport],
    },
    {
      key: "air_2",
      cost: 1_200_000n,
      ticks: 800,
      unlocks: [UnitType.MilitaryBase, UnitType.Fighter],
    },
    {
      key: "air_3",
      cost: 3_000_000n,
      ticks: 1200,
      unlocks: [],
      upgrade: "fighter_mk2",
    },
  ],
  nuclear: [
    {
      key: "nuclear_1",
      cost: 800_000n,
      ticks: 600,
      unlocks: [UnitType.MissileSilo, UnitType.AtomBomb],
    },
    {
      key: "nuclear_2",
      cost: 3_000_000n,
      ticks: 1200,
      unlocks: [UnitType.HydrogenBomb],
    },
  ],
  energy: [
    {
      key: "energy_1",
      cost: 2_000_000n,
      ticks: 900,
      unlocks: [UnitType.PulseShield],
    },
    {
      key: "energy_2",
      cost: 8_000_000n,
      ticks: 1800,
      unlocks: [UnitType.Railgun, UnitType.RailgunShot],
    },
  ],
  // Civil defence: the answer to natural phenomena and economic crises.
  civil: [
    {
      key: "civil_1",
      cost: 400_000n,
      ticks: 500,
      unlocks: [],
      upgrade: "seismic",
    },
    {
      key: "civil_2",
      cost: 1_000_000n,
      ticks: 800,
      unlocks: [],
      upgrade: "relief",
    },
  ],
};

/** The branch and level (1-based) that unlocks `type`, if it is locked. */
export function techRequirement(
  type: UnitType,
): { branch: TechBranch; level: number } | null {
  for (const branch of TECH_BRANCHES) {
    const levels = TECH_TREE[branch];
    for (let i = 0; i < levels.length; i++) {
      if (levels[i].unlocks.includes(type)) {
        return { branch, level: i + 1 };
      }
    }
  }
  return null;
}

export type TechLevels = Record<TechBranch, number>;

export function noTech(): TechLevels {
  return { naval: 0, air: 0, nuclear: 0, energy: 0, civil: 0 };
}

/** Whether a nation with these `levels` has researched `upgrade`. */
export function hasTechUpgrade(
  levels: TechLevels,
  upgrade: TechUpgrade,
): boolean {
  for (const branch of TECH_BRANCHES) {
    const i = TECH_TREE[branch].findIndex((l) => l.upgrade === upgrade);
    if (i >= 0) return levels[branch] > i;
  }
  return false;
}
