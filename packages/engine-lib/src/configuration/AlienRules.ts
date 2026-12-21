import { UnitType } from "@openfront/engine-api/game/GameTypes";

/**
 * Frente Orbital — the buildings of the aliens' colonies: what each costs
 * them, how much it takes to bring down and what it does. They pay with gold
 * of their own (the nest makes a little, extractors most of it).
 *
 * For scale: a fighter hits for 250-400 every 1.5 s, so one alone needs about
 * 15 s for a level-1 tower and half a minute for a nest; a tower takes about
 * 9 s to bring down a fighter (1500), 7 s for a warship (1000), and half a
 * minute for an aircraft carrier (6000). Any nuke or railgun slug that lands
 * on them levels them, and so does taking the ground they stand on.
 */
export type AlienStructureType =
  | UnitType.AlienNest
  | UnitType.AlienIncubator
  | UnitType.AlienExtractor
  | UnitType.AlienTower
  | UnitType.AlienShieldGenerator
  | UnitType.AlienBeacon;

export interface AlienStructureRules {
  /** Gold for level 1; each level costs costGrowth times the one before. */
  cost: number;
  /** At level 1; each level adds healthStepPercent of it. */
  health: number;
  maxLevel: number;
}

export const ALIEN_STRUCTURES: Record<AlienStructureType, AlienStructureRules> =
  {
    // The heart of a colony: the rest is built around it, and dies with it.
    [UnitType.AlienNest]: { cost: 1_200_000, health: 6_000, maxLevel: 5 },
    // Hatches saucers and troops.
    [UnitType.AlienIncubator]: { cost: 500_000, health: 2_500, maxLevel: 4 },
    // Gold from the ground, more from rough terrain.
    [UnitType.AlienExtractor]: { cost: 250_000, health: 1_800, maxLevel: 4 },
    // Shoots ships and aircraft in range.
    [UnitType.AlienTower]: { cost: 450_000, health: 3_200, maxLevel: 5 },
    // Takes most of the damage off what stands in its range.
    [UnitType.AlienShieldGenerator]: {
      cost: 700_000,
      health: 2_200,
      maxLevel: 4,
    },
    // Calls down a new colony somewhere else, then burns out.
    [UnitType.AlienBeacon]: { cost: 900_000, health: 1_500, maxLevel: 3 },
  };

export const ALIENS = {
  costGrowth: { num: 8, den: 5 },
  healthStepPercent: 35,
  /** Gold the aliens land with, per nest. */
  startingGold: 900_000,
  /** Gold a second from a nest and from an extractor, per level. */
  nestIncome: 5_000,
  extractorIncome: 6_000,
  /** What an extractor yields on highland and on mountains, in percent. */
  highlandPercent: 150,
  mountainPercent: 200,
  /** Ticks between two hatchings of a level-1 incubator. */
  hatchTicks: 450,
  /** Troops that come out with every saucer, per level. */
  hatchTroops: 4_000,
  /** Saucers each incubator level lets them have on top of the usual few. */
  hatchShips: 1,
  /** Tiles, at level 1 and more for each level. */
  towerRange: { base: 26, step: 3 },
  /** Ticks between shots, and damage at level 1 and per level. */
  towerCooldown: 15,
  towerDamage: { base: 170, step: 55 },
  shieldRange: { base: 18, step: 4 },
  /** Percent of a hit that still gets through a shield generator. */
  shieldLetsThrough: 35,
  /** Ticks a level-1 beacon calls before the new colony lands. */
  beaconTicks: 900,
  /** How far off it lands (tiles, least and most) and how much it takes. */
  beaconReach: { min: 45, max: 130 },
  beaconPatch: 9,
  /** Room around a nest its colony builds in, and between two buildings. */
  colonyRadius: 34,
  spacing: 9,
  /** Ticks between two decisions of a colony. */
  buildTicks: 60,
  /** Nests in all, however many beacons call. */
  maxNests: 8,
  /** Gold for whoever destroys one, per level. */
  bounty: 120_000,
} as const;

const TYPES = Object.keys(ALIEN_STRUCTURES) as AlienStructureType[];

export function isAlienStructure(type: UnitType): type is AlienStructureType {
  return (TYPES as UnitType[]).includes(type);
}

/** Gold for level n of an alien building (1 = putting it up). */
export function alienStructureCost(
  type: AlienStructureType,
  level: number,
): bigint {
  let above = BigInt(ALIEN_STRUCTURES[type].cost);
  let below = 1n;
  for (let i = 1; i < level; i++) {
    above *= BigInt(ALIENS.costGrowth.num);
    below *= BigInt(ALIENS.costGrowth.den);
  }
  return above / below;
}

export function alienStructureHealth(
  type: AlienStructureType,
  level: number,
): number {
  const percent = 100 + ALIENS.healthStepPercent * (Math.max(1, level) - 1);
  return Math.floor((ALIEN_STRUCTURES[type].health * percent) / 100);
}

export function alienTowerRange(level: number): number {
  return ALIENS.towerRange.base + ALIENS.towerRange.step * (level - 1);
}

export function alienShieldRange(level: number): number {
  return ALIENS.shieldRange.base + ALIENS.shieldRange.step * (level - 1);
}

/** What a colony of a nest of this level grows to. */
export function colonyPlan(
  nestLevel: number,
): Record<Exclude<AlienStructureType, UnitType.AlienNest>, number> {
  const n = Math.max(1, nestLevel);
  return {
    [UnitType.AlienExtractor]: 1 + n,
    [UnitType.AlienTower]: n,
    [UnitType.AlienIncubator]: 1 + Math.floor(n / 3),
    [UnitType.AlienShieldGenerator]: n >= 2 ? 1 + Math.floor(n / 5) : 0,
    [UnitType.AlienBeacon]: n >= 2 ? 1 : 0,
  };
}
