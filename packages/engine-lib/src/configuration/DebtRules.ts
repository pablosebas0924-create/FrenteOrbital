/**
 * Frente Orbital — shared credit / debt rules used by both the engine
 * (FrenteDebt, PlayerExecution, DebtLedgerExecution) and the client credit
 * panel (FrenteCredit).
 *
 * Borrowing up to DEBT_SAFE_THRESHOLD_PERCENT (50%) of the nation's credit
 * limit is completely safe: flat 10% interest, no instability penalties, and
 * a standard bankruptcy if a deadline is missed.
 *
 * Going above 50% of the limit enters the unstable zone (instability 1..100),
 * split into tiers (see debtTier): tense, unstable, critical and collapse.
 * - interest on loans pushing past 50% climbs from 10% up to 60%;
 * - worker income drops proportionally (up to -75% at 100% debt);
 * - troops desert every 5 seconds (up to 5% of the army each time);
 * - from instability 25 (debt > 62.5% of limit) riots break out every 15 s:
 *   border land secedes, and deeper in debt buildings are wrecked and gold
 *   flees the treasury;
 * - missing a deadline while unstable triggers a national catastrophe scaled
 *   by instability (up to 90% of the land, 95% of buildings and fleets and
 *   98% of the army gone, every alliance broken, and a long economic crisis).
 */

export const DEBT_SAFE_THRESHOLD_PERCENT = 50;
export const DEBT_INTEREST_PERCENT = 10n;
/** Extra interest percentage points added at 100% instability (10% → 60%). */
export const DEBT_MAX_RISK_INTEREST_PERCENT = 50;
/** Maximum worker gold income reduction (%) at 100% instability. */
export const DEBT_MAX_INCOME_PENALTY_PERCENT = 75;
export const DEFAULT_SURCHARGE_PERCENT = 50n;
/** Army desertion (%) when defaulting inside the safe zone (<= 50% limit). */
export const DEFAULT_SAFE_TROOP_LOSS_PERCENT = 30;
export const GARNISH_PERCENT = 50n;
export const GARNISH_EVERY_TICKS = 10;
/** Warn this long before a deadline that isn't met yet (one minute). */
export const DEBT_WARNING_TICKS = 600;
/** How often unstable nations suffer troop desertion (5 seconds). */
export const INSTABILITY_TICK_INTERVAL = 50;
/** Army share lost per desertion, per ten thousand and instability point. */
export const DESERTION_PER_10K_PER_INSTABILITY = 5;
/** How often nations at DEBT_RIOT_INSTABILITY or worse riot (15 seconds). */
export const INSTABILITY_UNREST_INTERVAL = 150;
/** Instability from which riots break out (debt > 62.5% of the limit). */
export const DEBT_RIOT_INSTABILITY = 25;
/** Instability from which riots wreck buildings (debt > 75% of the limit). */
export const DEBT_WRECK_INSTABILITY = 50;
/** Instability from which riots raze buildings and gold flees (> 87.5%). */
export const DEBT_FLIGHT_INSTABILITY = 75;
/** Treasury share (%) that flees in each riot at 100% instability. */
export const DEBT_MAX_GOLD_FLIGHT_PERCENT = 12;
/** Loans one nation may have open at once. */
export const MAX_LOANS = 20;

/**
 * How bad it is, 0..4: 0 safe (<= 50% of limit), 1 tense (desertion and
 * income drag), 2 unstable (riots), 3 critical (riots wreck buildings),
 * 4 collapse (buildings razed, capital flight).
 */
export type DebtTier = 0 | 1 | 2 | 3 | 4;

export function debtTier(instability: number): DebtTier {
  if (instability <= 0) return 0;
  if (instability < DEBT_RIOT_INSTABILITY) return 1;
  if (instability < DEBT_WRECK_INSTABILITY) return 2;
  if (instability < DEBT_FLIGHT_INSTABILITY) return 3;
  return 4;
}

/** Troops lost in one desertion (every INSTABILITY_TICK_INTERVAL ticks). */
export function debtDesertion(troops: number, instability: number): number {
  if (instability <= 0 || troops <= 0) return 0;
  const inst = Math.min(100, instability);
  return Math.floor(
    (troops * inst * DESERTION_PER_10K_PER_INSTABILITY) / 10_000,
  );
}

/** Treasury share (%) that flees in one riot at `instability`. */
export function debtGoldFlightPercent(instability: number): number {
  if (instability < DEBT_FLIGHT_INSTABILITY) return 0;
  const inst = Math.min(100, instability);
  return Math.max(1, Math.floor((inst * DEBT_MAX_GOLD_FLIGHT_PERCENT) / 100));
}

export interface CatastropheProfile {
  /** True when defaulting in the unstable zone (> 50% of credit limit). */
  catastrophic: boolean;
  /** Surcharge added to owed debt (%). */
  surchargePercent: number;
  /** Percentage of army that deserts immediately. */
  troopLossPercent: number;
  /** Percentage of owned tiles that collapse into neutral land. */
  tileLossPercent: number;
  /** Percentage of active structures destroyed on collapse. */
  structureLossPercent: number;
  /** Percentage of military/navy/air units lost on collapse. */
  unitLossPercent: number;
  /** Whether existing alliances collapse. */
  breakAlliances: boolean;
  /** Duration of the ensuing economic crisis (ticks), when weather is active. */
  crisisTicks: number;
}

/**
 * Returns debt instability on a 0..100 integer scale:
 * - 0 when debt <= 50% of limit (safe zone);
 * - 1..100 scaling linearly as debt climbs from >50% to >=100% of limit.
 */
export function debtInstability(debt: bigint, limit: bigint): number {
  if (debt <= 0n || limit <= 0n) return 0;
  const safe = (limit * BigInt(DEBT_SAFE_THRESHOLD_PERCENT)) / 100n;
  if (debt <= safe) return 0;
  const span = limit - safe;
  if (span <= 0n) return 100;
  const excess = debt - safe;
  const raw = Number((excess * 100n + span - 1n) / span);
  return Math.min(100, Math.max(1, raw));
}

/**
 * Interest percentage charged on a new loan of `amount` when the nation
 * already owes `currentDebt` against `limit`.
 * Stays at 10% as long as the loan keeps total debt within the 50% safe zone;
 * climbs up to 60% as debt approaches 100% of the limit.
 */
export function loanInterestPercent(
  currentDebt: bigint,
  amount: bigint,
  limit: bigint,
): bigint {
  if (amount <= 0n || limit <= 0n) return DEBT_INTEREST_PERCENT;
  const baseOwed = amount + (amount * DEBT_INTEREST_PERCENT) / 100n;
  const inst = debtInstability(currentDebt + baseOwed, limit);
  if (inst <= 0) return DEBT_INTEREST_PERCENT;
  const extra = Math.ceil((inst * DEBT_MAX_RISK_INTEREST_PERCENT) / 100);
  return DEBT_INTEREST_PERCENT + BigInt(extra);
}

/**
 * What borrowing `amount` adds to the debt (interest included). When
 * `currentDebt` and `limit` are provided, interest scales past the 50% safe
 * threshold; otherwise the base 10% rate is used.
 */
export function owedFor(amount: bigint, currentDebt = 0n, limit = 0n): bigint {
  if (amount <= 0n) return 0n;
  const rate =
    limit > 0n
      ? loanInterestPercent(currentDebt, amount, limit)
      : DEBT_INTEREST_PERCENT;
  return amount + (amount * rate) / 100n;
}

/**
 * Largest principal that can be borrowed so that `currentDebt + owedFor(...)`
 * does not exceed `targetCap` (while computing risk interest against `limit`).
 */
export function maxPrincipalToCap(
  currentDebt: bigint,
  targetCap: bigint,
  limit: bigint,
): bigint {
  const room = targetCap - currentDebt;
  if (room <= 0n) return 0n;
  let lo = 0n;
  let hi = room;
  while (lo < hi) {
    const mid = (lo + hi + 1n) / 2n;
    if (currentDebt + owedFor(mid, currentDebt, limit) <= targetCap) {
      lo = mid;
    } else {
      hi = mid - 1n;
    }
  }
  return lo;
}

/**
 * Largest principal that keeps total debt inside the 50% safe zone.
 */
export function maxSafePrincipal(currentDebt: bigint, limit: bigint): bigint {
  const safeCap = (limit * BigInt(DEBT_SAFE_THRESHOLD_PERCENT)) / 100n;
  return maxPrincipalToCap(currentDebt, safeCap, limit);
}

/**
 * Percent of normal worker gold income earned at `instability` (0..100).
 * 100% in the safe zone; drops smoothly down to 25% at maximum instability.
 */
export function debtIncomePercent(instability: number): number {
  if (instability <= 0) return 100;
  const clamped = Math.min(100, Math.max(0, instability));
  return 100 - Math.floor((clamped * DEBT_MAX_INCOME_PENALTY_PERCENT) / 100);
}

/**
 * Consequences of defaulting at a given `instability` level (0..100).
 * Safe-zone defaults (0) incur a moderate bankruptcy; unstable defaults (>0)
 * trigger an escalating national catastrophe that sinks the country.
 */
export function catastropheProfile(instability: number): CatastropheProfile {
  const inst = Math.min(100, Math.max(0, Math.floor(instability)));
  if (inst <= 0) {
    return {
      catastrophic: false,
      surchargePercent: Number(DEFAULT_SURCHARGE_PERCENT),
      troopLossPercent: DEFAULT_SAFE_TROOP_LOSS_PERCENT,
      tileLossPercent: 0,
      structureLossPercent: 0,
      unitLossPercent: 0,
      breakAlliances: false,
      crisisTicks: 0,
    };
  }
  return {
    catastrophic: true,
    surchargePercent: Number(DEFAULT_SURCHARGE_PERCENT) + inst,
    troopLossPercent: 70 + Math.floor((inst * 28) / 100),
    tileLossPercent: 35 + Math.floor((inst * 55) / 100),
    structureLossPercent: 50 + Math.floor((inst * 45) / 100),
    unitLossPercent: 45 + Math.floor((inst * 50) / 100),
    breakAlliances: true,
    crisisTicks: 900 + inst * 24,
  };
}
