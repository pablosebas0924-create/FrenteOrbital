/**
 * Frente Orbital — shared credit / debt rules used by both the engine
 * (FrenteDebt, PlayerExecution, DebtLedgerExecution) and the client credit
 * panel (FrenteCredit).
 *
 * Borrowing up to DEBT_SAFE_THRESHOLD_PERCENT (50%) of the nation's credit
 * limit is completely safe: flat 10% interest, no instability penalties, and
 * a standard bankruptcy if a deadline is missed.
 *
 * Going above 50% of the limit enters the unstable zone (instability 1..100):
 * - interest on loans pushing past 50% climbs from 10% up to 35%;
 * - worker income drops proportionally (up to -50% at 100% debt);
 * - troops desert periodically, and severe debt (>= 75% of limit) triggers
 *   border secession and infrastructure decay;
 * - missing a deadline while unstable triggers a national catastrophe scaled
 *   by instability (massive territory collapse, structure & fleet destruction,
 *   near-total desertion, alliance collapse, and harsher debt surcharge).
 */

export const DEBT_SAFE_THRESHOLD_PERCENT = 50;
export const DEBT_INTEREST_PERCENT = 10n;
/** Extra interest percentage points added at 100% instability (10% → 35%). */
export const DEBT_MAX_RISK_INTEREST_PERCENT = 25;
/** Maximum worker gold income reduction (%) at 100% instability. */
export const DEBT_MAX_INCOME_PENALTY_PERCENT = 50;
export const DEFAULT_SURCHARGE_PERCENT = 50n;
/** Army desertion (%) when defaulting inside the safe zone (<= 50% limit). */
export const DEFAULT_SAFE_TROOP_LOSS_PERCENT = 30;
export const GARNISH_PERCENT = 50n;
export const GARNISH_EVERY_TICKS = 10;
/** Warn this long before a deadline that isn't met yet (one minute). */
export const DEBT_WARNING_TICKS = 600;
/** How often unstable nations suffer troop desertion (10 seconds). */
export const INSTABILITY_TICK_INTERVAL = 100;
/** How often severely unstable nations (>= 50 instability) suffer unrest (30s). */
export const INSTABILITY_UNREST_INTERVAL = 300;
/** Loans one nation may have open at once. */
export const MAX_LOANS = 20;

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
 * climbs up to 35% as debt approaches 100% of the limit.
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
 * 100% in the safe zone; drops smoothly down to 50% at maximum instability.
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
    surchargePercent: Number(DEFAULT_SURCHARGE_PERCENT) + Math.floor(inst / 2),
    troopLossPercent: 55 + Math.floor((inst * 40) / 100),
    tileLossPercent: 25 + Math.floor((inst * 60) / 100),
    structureLossPercent: 35 + Math.floor((inst * 55) / 100),
    unitLossPercent: 30 + Math.floor((inst * 55) / 100),
    breakAlliances: inst >= 25,
    crisisTicks: 600 + inst * 18,
  };
}
