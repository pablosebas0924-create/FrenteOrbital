/**
 * Frente Orbital — credit (GameConfig.debt). A nation borrows gold against
 * its land, up to Config.debtLimit.
 *
 * - Safe zone (total debt <= 50% of limit): flat 10% interest, zero ongoing
 *   penalties, and standard bankruptcy if a deadline is missed.
 * - Unstable zone (total debt > 50% of limit): interest climbs from 10% up
 *   to 60%, worker income drops up to 75%, troops desert every 5 s, riots
 *   tear land, buildings and gold away (see debtTier), and missing a deadline unleashes a catastrophe that sinks the country
 *   (scaled by how deep into the unstable zone the nation went).
 *
 * Only plain data and functions: PlayerImpl keeps the account (and snapshots
 * it); DebtExecution and DebtLedgerExecution change it.
 */

import {
  catastropheProfile,
  DEBT_INTEREST_PERCENT,
  DEBT_MAX_INCOME_PENALTY_PERCENT,
  DEBT_MAX_RISK_INTEREST_PERCENT,
  DEBT_SAFE_THRESHOLD_PERCENT,
  DEBT_WARNING_TICKS,
  DEBT_RIOT_INSTABILITY,
  DEBT_WRECK_INSTABILITY,
  DEBT_FLIGHT_INSTABILITY,
  debtDesertion,
  debtGoldFlightPercent,
  debtIncomePercent,
  debtInstability,
  debtTier,
  DEFAULT_SAFE_TROOP_LOSS_PERCENT,
  DEFAULT_SURCHARGE_PERCENT,
  GARNISH_EVERY_TICKS,
  GARNISH_PERCENT,
  INSTABILITY_TICK_INTERVAL,
  INSTABILITY_UNREST_INTERVAL,
  loanInterestPercent,
  MAX_LOANS,
  maxPrincipalToCap,
  maxSafePrincipal,
  owedFor,
} from "@openfront/engine-lib/configuration/DebtRules";

export {
  catastropheProfile,
  DEBT_INTEREST_PERCENT,
  DEBT_MAX_INCOME_PENALTY_PERCENT,
  DEBT_MAX_RISK_INTEREST_PERCENT,
  DEBT_SAFE_THRESHOLD_PERCENT,
  DEBT_WARNING_TICKS,
  DEBT_RIOT_INSTABILITY,
  DEBT_WRECK_INSTABILITY,
  DEBT_FLIGHT_INSTABILITY,
  debtDesertion,
  debtGoldFlightPercent,
  debtIncomePercent,
  debtInstability,
  debtTier,
  DEFAULT_SAFE_TROOP_LOSS_PERCENT,
  DEFAULT_SURCHARGE_PERCENT,
  GARNISH_EVERY_TICKS,
  GARNISH_PERCENT,
  INSTABILITY_TICK_INTERVAL,
  INSTABILITY_UNREST_INTERVAL,
  loanInterestPercent,
  MAX_LOANS,
  maxSafePrincipal,
  owedFor,
};

export interface Loan {
  /** Gold still owed. */
  owed: bigint;
  /** What the loan owed when its current period began. */
  periodStart: bigint;
  /** Tick by which owed must be down to half of periodStart. */
  dueTick: number;
  /** The "deadline is close" warning went out this period. */
  warned: boolean;
}

export interface DebtAccount {
  loans: Loan[];
  /** Missed a deadline: no more credit, ever. */
  defaulted: boolean;
  /** What the default left owed (garnished every second). */
  penaltyDebt: bigint;
  /** Whether the "debt entered unstable zone" notice has fired. */
  unstableWarned: boolean;
  /** Highest debt tier (1..4) announced since the debt was last safe. */
  warnedTier: number;
}

export function emptyDebtAccount(): DebtAccount {
  return {
    loans: [],
    defaulted: false,
    penaltyDebt: 0n,
    unstableWarned: false,
    warnedTier: 0,
  };
}

export function copyDebtAccount(
  a: Omit<DebtAccount, "unstableWarned" | "warnedTier"> & {
    unstableWarned?: boolean;
    warnedTier?: number;
  },
): DebtAccount {
  return {
    loans: a.loans.map((l) => ({ ...l })),
    defaulted: a.defaulted,
    penaltyDebt: a.penaltyDebt,
    unstableWarned: a.unstableWarned ?? false,
    warnedTier: a.warnedTier ?? (a.unstableWarned ? 1 : 0),
  };
}

/** Nothing owed and never defaulted. */
export function debtAccountIsClear(a: DebtAccount): boolean {
  return a.loans.length === 0 && !a.defaulted && a.penaltyDebt === 0n;
}

export function totalDebt(a: DebtAccount): bigint {
  let total = a.penaltyDebt;
  for (const l of a.loans) total += l.owed;
  return total;
}

/** The most gold the nation can still borrow under `limit`. */
export function maxBorrow(a: DebtAccount, limit: bigint): bigint {
  if (a.defaulted || a.loans.length >= MAX_LOANS) return 0n;
  return maxPrincipalToCap(totalDebt(a), limit, limit);
}

/** The most gold the nation can borrow while staying inside the 50% safe zone. */
export function maxSafeBorrow(a: DebtAccount, limit: bigint): bigint {
  if (a.defaulted || a.loans.length >= MAX_LOANS) return 0n;
  return maxSafePrincipal(totalDebt(a), limit);
}

/**
 * Takes out a loan of up to `amount` (less if the limit is near). Returns
 * the gold actually lent (0 when nothing could be).
 */
export function borrow(
  a: DebtAccount,
  amount: bigint,
  limit: bigint,
  now: number,
  repayTicks: number,
): bigint {
  const max = maxBorrow(a, limit);
  const lent = amount < max ? amount : max;
  if (lent <= 0n) return 0n;
  const owed = owedFor(lent, totalDebt(a), limit);
  a.loans.push({
    owed,
    periodStart: owed,
    dueTick: now + repayTicks,
    warned: false,
  });
  return lent;
}

/**
 * Pays up to `amount` back: the default's debt first, then the oldest loans.
 * Returns the gold that went to the debt.
 */
export function repay(a: DebtAccount, amount: bigint): bigint {
  let left = amount;
  if (left <= 0n) return 0n;
  const fromPenalty = left < a.penaltyDebt ? left : a.penaltyDebt;
  a.penaltyDebt -= fromPenalty;
  left -= fromPenalty;
  for (const l of a.loans) {
    if (left <= 0n) break;
    const pay = left < l.owed ? left : l.owed;
    l.owed -= pay;
    left -= pay;
  }
  a.loans = a.loans.filter((l) => l.owed > 0n);
  return amount - left;
}

/** Gold still to pay on `loan` before its deadline. */
export function stillNeeded(loan: Loan): bigint {
  const need = loan.owed - loan.periodStart / 2n;
  return need > 0n ? need : 0n;
}

/** The loan whose deadline comes first, if any. */
export function nextLoan(a: DebtAccount): Loan | null {
  let next: Loan | null = null;
  for (const l of a.loans) {
    if (next === null || l.dueTick < next.dueTick) next = l;
  }
  return next;
}

/**
 * Checks the deadlines at tick `now`. A loan whose deadline has come rolls
 * over if half of it was paid back; otherwise the nation defaults. Returns
 * "default", or the loans that just got close to an unmet deadline.
 */
export function checkDeadlines(
  a: DebtAccount,
  now: number,
  repayTicks: number,
): "default" | Loan[] {
  const warnings: Loan[] = [];
  for (const l of a.loans) {
    if (now >= l.dueTick) {
      if (stillNeeded(l) > 0n) return "default";
      l.periodStart = l.owed;
      l.dueTick += repayTicks;
      l.warned = false;
    } else if (
      !l.warned &&
      l.dueTick - now <= DEBT_WARNING_TICKS &&
      stillNeeded(l) > 0n
    ) {
      l.warned = true;
      warnings.push(l);
    }
  }
  return warnings;
}

/**
 * Calls every loan in, with `surchargePercent` added on top, and bars the
 * nation from credit. Returns what it owes now.
 */
export function applyDefault(
  a: DebtAccount,
  surchargePercent: bigint = DEFAULT_SURCHARGE_PERCENT,
): bigint {
  const owed = totalDebt(a);
  a.penaltyDebt = owed + (owed * surchargePercent) / 100n;
  a.loans = [];
  a.defaulted = true;
  a.unstableWarned = false;
  a.warnedTier = 0;
  return a.penaltyDebt;
}
