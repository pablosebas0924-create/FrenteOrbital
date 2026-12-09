import { UnitType } from "@openfront/engine-api/game/GameTypes";

/**
 * Frente Orbital — the technology tree. Gold buys research in four branches;
 * each level takes a while and unlocks what it lists. With the tree on
 * (GameConfig.techTree), the strongest weapons aren't there from the start.
 * Shared by the engine (rules) and the client (the tree screen).
 */
export type TechBranch = "naval" | "air" | "nuclear" | "energy";

export const TECH_BRANCHES: readonly TechBranch[] = [
  "naval",
  "air",
  "nuclear",
  "energy",
];

export interface TechLevel {
  /** Translation key suffix of the level (frente.tech.<key>). */
  key: string;
  cost: bigint;
  /** Research time in ticks (10 per second). */
  ticks: number;
  /** Units this level unlocks (empty: an upgrade, see `upgrade`). */
  unlocks: readonly UnitType[];
  /** An improvement rather than new units. */
  upgrade?: "fighter_mk2";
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
    {
      key: "nuclear_3",
      cost: 8_000_000n,
      ticks: 1800,
      unlocks: [UnitType.MIRV],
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
  return { naval: 0, air: 0, nuclear: 0, energy: 0 };
}
