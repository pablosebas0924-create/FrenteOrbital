/**
 * Frente Orbital — what a pulse shield covers, how often it turns a railgun
 * slug away and what each level costs. All the numbers to tune are here:
 *
 *   cost(n)   = baseCost   × 1.8^(n-1)
 *   range(n)  = baseRange  × (1 + 0.15 × (n-1))
 *   chance(n) = 0.95 - (0.95 - baseChance) × 0.8^(n-1)
 *
 * Whole numbers only (growth rates as fractions, chances in ten-thousandths),
 * so every client gets the same results.
 */
export const PULSE_SHIELD = {
  /** Gold for a new shield; each level costs growth times the one before. */
  baseCost: 2_000_000,
  costGrowth: { num: 9, den: 5 },
  /** Tiles covered at level 1, and percent of it each level adds. */
  baseRange: 35,
  rangeStepPercent: 15,
  /** Chance to intercept at level 1 and the limit it closes in on. */
  baseChance: 7_000,
  maxChance: 9_500,
  /** Share of the distance to the limit that is left after each level. */
  chanceGap: { num: 4, den: 5 },
  /** Of the slugs intercepted, how many are deflected (the rest stop dead). */
  deflectShare: { num: 5, den: 7 },
} as const;

/** What pulseShieldChances are out of. */
export const CHANCE_SCALE = 10_000;

const steps = (level: number) => Math.max(1, Math.floor(level)) - 1;

/** Gold for level n of a shield: building it is level 1. */
export function pulseShieldCost(level: number): bigint {
  const { num, den } = PULSE_SHIELD.costGrowth;
  let above = BigInt(PULSE_SHIELD.baseCost);
  let below = 1n;
  // Rounded once, at the end.
  for (let i = steps(level); i > 0; i--) {
    above *= BigInt(num);
    below *= BigInt(den);
  }
  return above / below;
}

/** Radius covered at a level, in tiles. */
export function pulseShieldRange(level: number): number {
  const percent = 100 + PULSE_SHIELD.rangeStepPercent * steps(level);
  return Math.round((PULSE_SHIELD.baseRange * percent) / 100);
}

export interface ShieldChances {
  /** Out of CHANCE_SCALE; the three add up to it. */
  deflect: number;
  stop: number;
  fail: number;
}

/** What happens to a slug that meets a shield of this level. */
export function pulseShieldChances(level: number): ShieldChances {
  const { baseChance, maxChance, chanceGap, deflectShare } = PULSE_SHIELD;
  let gap = maxChance - baseChance;
  for (let i = steps(level); i > 0; i--) {
    gap = (gap * chanceGap.num) / chanceGap.den;
  }
  const hit = Math.round(maxChance - gap);
  const deflect = Math.round((hit * deflectShare.num) / deflectShare.den);
  return { deflect, stop: hit - deflect, fail: CHANCE_SCALE - hit };
}
