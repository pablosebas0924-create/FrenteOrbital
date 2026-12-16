import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import {
  FrenteDebtUpdate,
  FrenteEventUpdate,
  GameUpdate,
  GameUpdateType,
} from "@openfront/engine-api/game/GameUpdates";
import { IntentSchema } from "@openfront/engine-api/Schemas";
import { DebtExecution } from "@openfront/engine/execution/DebtExecution";
import { DebtLedgerExecution } from "@openfront/engine/execution/DebtLedgerExecution";
import {
  borrow,
  catastropheProfile,
  checkDeadlines,
  debtDesertion,
  debtGoldFlightPercent,
  debtIncomePercent,
  debtInstability,
  debtTier,
  emptyDebtAccount,
  INSTABILITY_TICK_INTERVAL,
  INSTABILITY_UNREST_INTERVAL,
  loanInterestPercent,
  maxBorrow,
  maxSafeBorrow,
  repay,
  stillNeeded,
  totalDebt,
} from "@openfront/engine/game/FrenteDebt";
import { Game, Player } from "@openfront/engine/game/Game";
import { setup } from "./util/Setup";
import { executeTicks } from "./util/utils";

// Frente Orbital: crédito (límite ampliado, zona segura ≤50%, inestabilidad progresiva >50% y catástrofe al impagar).

const REPAY_TICKS = 5 * 600;

describe("credit rules", () => {
  test("borrowing within the 50% safe zone charges 10% interest and causes 0 instability", () => {
    const a = emptyDebtAccount();
    const limit = 1_000_000n;
    expect(debtInstability(0n, limit)).toBe(0);
    // 454_546 + floor(454_546 * 10 / 100) = 500_000 exact (<= 50% safe cap).
    expect(maxSafeBorrow(a, limit)).toBe(454_546n);
    expect(borrow(a, 400_000n, limit, 0, REPAY_TICKS)).toBe(400_000n);
    expect(totalDebt(a)).toBe(440_000n);
    expect(debtInstability(totalDebt(a), limit)).toBe(0);
    expect(debtIncomePercent(0)).toBe(100);
    // Right up to 50% exact is still completely safe.
    expect(debtInstability(500_000n, limit)).toBe(0);
    expect(debtInstability(500_001n, limit)).toBe(1);
  });

  test("borrowing above 50% scales interest up to 60% and respects the limit", () => {
    const a = emptyDebtAccount();
    const limit = 1_000_000n;
    // Safe loan: 10%
    expect(loanInterestPercent(0n, 400_000n, limit)).toBe(10n);
    // Unstable loans: interest climbs progressively with debt ratio
    const midRate = loanInterestPercent(0n, 600_000n, limit);
    const highRate = loanInterestPercent(0n, 750_000n, limit);
    expect(midRate > 10n).toBe(true);
    expect(highRate > midRate).toBe(true);
    expect(loanInterestPercent(900_000n, 100_000n, limit)).toBe(60n);

    const max = maxBorrow(a, limit);
    expect(max > 0n).toBe(true);
    expect(borrow(a, 5_000_000n, limit, 0, REPAY_TICKS)).toBe(max);
    expect(totalDebt(a) <= limit).toBe(true);
    // Interest steps can leave a sliver of room, never 1% of the limit.
    expect(limit - totalDebt(a) < limit / 100n).toBe(true);
    expect(debtInstability(totalDebt(a), limit)).toBe(100);
  });

  test("catastrophe profile stays mild in safe zone and escalates past 50%", () => {
    const safe = catastropheProfile(0);
    const low = catastropheProfile(20);
    const high = catastropheProfile(80);
    const max = catastropheProfile(100);

    expect(safe.catastrophic).toBe(false);
    expect(safe.tileLossPercent).toBe(0);
    expect(safe.structureLossPercent).toBe(0);
    expect(safe.troopLossPercent).toBe(30);

    expect(low.catastrophic).toBe(true);
    expect(low.tileLossPercent).toBeGreaterThan(25);
    expect(high.tileLossPercent).toBeGreaterThan(low.tileLossPercent);
    expect(max.tileLossPercent).toBe(90);
    expect(max.troopLossPercent).toBe(98);
    expect(max.structureLossPercent).toBe(95);
    expect(max.unitLossPercent).toBe(95);
    expect(max.surchargePercent).toBe(150);
    // Any unstable default breaks every alliance.
    expect(low.breakAlliances).toBe(true);
    expect(max.breakAlliances).toBe(true);
  });

  test("instability tiers escalate penalties: income, desertion and capital flight", () => {
    expect(debtTier(0)).toBe(0);
    expect(debtTier(1)).toBe(1);
    expect(debtTier(24)).toBe(1);
    expect(debtTier(25)).toBe(2);
    expect(debtTier(50)).toBe(3);
    expect(debtTier(75)).toBe(4);
    expect(debtTier(100)).toBe(4);

    expect(debtIncomePercent(100)).toBe(25);
    expect(debtIncomePercent(50)).toBe(63);

    expect(debtDesertion(100_000, 0)).toBe(0);
    // 5% of the army every 5 seconds at full instability.
    expect(debtDesertion(100_000, 100)).toBe(5_000);
    expect(debtDesertion(100_000, 50)).toBe(2_500);

    expect(debtGoldFlightPercent(74)).toBe(0);
    expect(debtGoldFlightPercent(75)).toBe(9);
    expect(debtGoldFlightPercent(100)).toBe(12);
  });

  test("paying half back before the deadline rolls the loan over", () => {
    const a = emptyDebtAccount();
    borrow(a, 100_000n, 1_000_000n, 0, REPAY_TICKS);
    expect(stillNeeded(a.loans[0])).toBe(55_000n);
    expect(repay(a, 55_000n)).toBe(55_000n);
    expect(checkDeadlines(a, REPAY_TICKS, REPAY_TICKS)).toEqual([]);
    expect(a.loans[0].dueTick).toBe(2 * REPAY_TICKS);
    expect(stillNeeded(a.loans[0])).toBe(27_500n);
  });

  test("missing a deadline defaults", () => {
    const a = emptyDebtAccount();
    borrow(a, 100_000n, 1_000_000n, 0, REPAY_TICKS);
    repay(a, 50_000n);
    expect(checkDeadlines(a, REPAY_TICKS - 1, REPAY_TICKS)).not.toBe("default");
    expect(checkDeadlines(a, REPAY_TICKS, REPAY_TICKS)).toBe("default");
  });

  test("repaying more than owed only takes what is owed", () => {
    const a = emptyDebtAccount();
    borrow(a, 10_000n, 1_000_000n, 0, REPAY_TICKS);
    expect(repay(a, 1_000_000n)).toBe(11_000n);
    expect(a.loans).toEqual([]);
  });
});

describe("credit in a game", () => {
  let game: Game;
  let borrower: Player;

  async function creditGame(debt: { enabled: boolean; repayMinutes?: number }) {
    game = await setup("big_plains", { instantBuild: true, debt }, [
      new PlayerInfo("borrower", PlayerType.Human, null, "borrower"),
      new PlayerInfo("other", PlayerType.Human, null, "other"),
    ]);
    borrower = game.player("borrower");
    for (let y = 0; y < 40; y++) {
      for (let x = 0; x < 40; x++) {
        const t = game.ref(x, y);
        if (game.isLand(t) && !game.hasOwner(t)) borrower.conquer(t);
      }
    }
    const other = game.player("other");
    other.conquer(game.ref(150, 150));
    game.addExecution(new DebtLedgerExecution());
    executeTicks(game, 1);
  }

  function recordUpdates(): GameUpdate[] {
    const seen: GameUpdate[] = [];
    const add = game.addUpdate.bind(game);
    game.addUpdate = (u: GameUpdate) => {
      seen.push(u);
      add(u);
    };
    return seen;
  }

  test("the debt intent parses", () => {
    expect(
      IntentSchema.safeParse({ type: "debt", action: "borrow", amount: 5000 })
        .success,
    ).toBe(true);
    expect(
      IntentSchema.safeParse({ type: "debt", action: "steal", amount: 5000 })
        .success,
    ).toBe(false);
  });

  test("borrowing does nothing when credit is off", async () => {
    await creditGame({ enabled: false });
    const before = borrower.gold();
    game.addExecution(new DebtExecution(borrower, "borrow", 100_000));
    executeTicks(game, 1);
    expect(borrower.gold()).toBe(before);
    expect(totalDebt(borrower.debtAccount())).toBe(0n);
  });

  test("the increased limit grows with land from 1M up to 20M", async () => {
    await creditGame({ enabled: true });
    const tiles = borrower.numTilesOwned();
    expect(game.config().debtLimit(tiles)).toBe(1_000_000n);
    expect(game.config().debtLimit(10_000)).toBe(4_000_000n);
    expect(game.config().debtLimit(1_000_000)).toBe(20_000_000n);
  });

  test("safe loan (<= 50% limit) adds gold without income penalty or instability", async () => {
    await creditGame({ enabled: true, repayMinutes: 5 });
    const gold = borrower.gold();
    const earned = borrower.goldEarned();
    const seen = recordUpdates();
    // 400k borrowed => 440k owed <= 500k (50% of 1M limit): completely safe.
    game.addExecution(new DebtExecution(borrower, "borrow", 400_000));
    executeTicks(game, 1);
    expect(borrower.gold() - gold).toBe(400_000n);
    expect(borrower.goldEarned()).toBe(earned);
    expect(totalDebt(borrower.debtAccount())).toBe(440_000n);
    expect(
      debtInstability(
        totalDebt(borrower.debtAccount()),
        game.config().debtLimit(borrower.numTilesOwned()),
      ),
    ).toBe(0);

    const tilesBefore = borrower.numTilesOwned();
    executeTicks(game, INSTABILITY_UNREST_INTERVAL + 5);
    expect(borrower.numTilesOwned()).toBe(tilesBefore);
    expect(
      seen.some(
        (u) =>
          u.type === GameUpdateType.FrenteEvent &&
          ((u as FrenteEventUpdate).kind === "debt_unstable" ||
            (u as FrenteEventUpdate).kind === "debt_unrest"),
      ),
    ).toBe(false);
  });

  test("paying half back in time avoids default", async () => {
    await creditGame({ enabled: true, repayMinutes: 5 });
    game.addExecution(new DebtExecution(borrower, "borrow", 200_000));
    executeTicks(game, 1);
    game.addExecution(new DebtExecution(borrower, "repay", 110_000));
    executeTicks(game, 1);
    const troops = borrower.troops();
    executeTicks(game, REPAY_TICKS + 5);
    expect(borrower.debtAccount().defaulted).toBe(false);
    expect(totalDebt(borrower.debtAccount())).toBe(110_000n);
    expect(borrower.troops()).toBeGreaterThanOrEqual(troops);
  });

  test("missing deadline inside the safe zone triggers standard bankruptcy without losing land", async () => {
    await creditGame({ enabled: true, repayMinutes: 5 });
    // 300k borrowed => 330k owed (33% of 1M limit: safe zone).
    game.addExecution(new DebtExecution(borrower, "borrow", 300_000));
    executeTicks(game, 1);
    const seen = recordUpdates();
    borrower.removeGold(borrower.gold());
    const tilesBefore = borrower.numTilesOwned();
    executeTicks(game, REPAY_TICKS - 2);
    expect(
      seen.some(
        (u) =>
          u.type === GameUpdateType.FrenteEvent &&
          (u as FrenteEventUpdate).kind === "debt_warning",
      ),
    ).toBe(true);
    const troopsBefore = borrower.troops();
    executeTicks(game, 3);

    const account = borrower.debtAccount();
    expect(account.defaulted).toBe(true);
    // Standard debt_default, NOT catastrophe, and territory stays intact.
    const fired = seen.find(
      (u) =>
        u.type === GameUpdateType.FrenteEvent &&
        (u as FrenteEventUpdate).kind === "debt_default",
    ) as FrenteEventUpdate | undefined;
    expect(fired?.label).toBe("495000");
    expect(
      seen.some(
        (u) =>
          u.type === GameUpdateType.FrenteEvent &&
          (u as FrenteEventUpdate).kind === "debt_catastrophe",
      ),
    ).toBe(false);
    expect(borrower.numTilesOwned()).toBe(tilesBefore);
    // 30% army desertion (give or take one tick of growth).
    expect(borrower.troops()).toBeLessThan(troopsBefore * 0.75);
    expect(borrower.troops()).toBeGreaterThan(troopsBefore * 0.6);

    // No more credit.
    const gold = borrower.gold();
    game.addExecution(new DebtExecution(borrower, "borrow", 10_000));
    executeTicks(game, 1);
    expect(borrower.gold() <= gold + 1_000n).toBe(true);
    expect(account.loans).toEqual([]);

    // Half the treasury goes to the creditors every second.
    borrower.setGold(100_000n);
    const owed = account.penaltyDebt;
    executeTicks(game, 10);
    expect(borrower.gold() < 60_000n).toBe(true);
    expect(account.penaltyDebt < owed).toBe(true);

    const sent = seen.filter((u) => u.type === GameUpdateType.FrenteDebt);
    const last = sent[sent.length - 1] as FrenteDebtUpdate;
    const row = last.players.find((p) => p.player === borrower.smallID());
    expect(row?.defaulted).toBe(true);
    expect(row?.debt).toBe(Number(account.penaltyDebt));
  });

  test("borrowing above 50% causes instability, unrest, and recovering to <=50% restores stability", async () => {
    await creditGame({ enabled: true, repayMinutes: 5 });
    const seen = recordUpdates();
    // Max out credit (instability = 100%).
    game.addExecution(new DebtExecution(borrower, "borrow", 5_000_000));
    executeTicks(game, 2);

    expect(
      seen.some(
        (u) =>
          u.type === GameUpdateType.FrenteEvent &&
          (u as FrenteEventUpdate).kind === "debt_unstable",
      ),
    ).toBe(true);

    // Severe instability (>= 75% debt) causes border unrest and tile loss.
    const tilesBefore = borrower.numTilesOwned();
    executeTicks(game, INSTABILITY_UNREST_INTERVAL + INSTABILITY_TICK_INTERVAL);
    expect(borrower.numTilesOwned()).toBeLessThan(tilesBefore);
    expect(
      seen.some(
        (u) =>
          u.type === GameUpdateType.FrenteEvent &&
          (u as FrenteEventUpdate).kind === "debt_unrest",
      ),
    ).toBe(true);

    // Repay back down below 50% of limit => instability drops back to 0.
    borrower.setGold(1_000_000n);
    game.addExecution(new DebtExecution(borrower, "repay", 600_000));
    executeTicks(game, 2);
    expect(
      debtInstability(
        totalDebt(borrower.debtAccount()),
        game.config().debtLimit(borrower.numTilesOwned()),
      ),
    ).toBe(0);
    expect(borrower.debtAccount().unstableWarned).toBe(false);
  });

  test("riots start at tier 2 (debt > 62.5%) and tear border land away", async () => {
    await creditGame({ enabled: true, repayMinutes: 5 });
    for (let i = 0; i < 4; i++) {
      borrower.buildUnit(UnitType.City, game.ref(10 + i * 3, 15), {}, true);
    }
    const seen = recordUpdates();
    // 540k at ~20% interest => ~648k owed of 1M => instability ~30 (tier 2).
    game.addExecution(new DebtExecution(borrower, "borrow", 540_000));
    executeTicks(game, 1);
    const limit = game.config().debtLimit(borrower.numTilesOwned());
    const inst = debtInstability(totalDebt(borrower.debtAccount()), limit);
    expect(debtTier(inst)).toBe(2);
    const tilesBefore = borrower.numTilesOwned();
    executeTicks(game, INSTABILITY_UNREST_INTERVAL + 2);
    expect(borrower.numTilesOwned()).toBeLessThan(tilesBefore);
    const riot = seen.find(
      (u) =>
        u.type === GameUpdateType.FrenteEvent &&
        (u as FrenteEventUpdate).kind === "debt_unrest",
    ) as FrenteEventUpdate | undefined;
    expect(riot?.points?.[1]).toBeGreaterThan(0);
    // Tier 2 riots spare the buildings.
    expect(riot?.points?.[2]).toBe(0);
    expect(borrower.units(UnitType.City).length).toBe(4);
    const tierEvent = seen.find(
      (u) =>
        u.type === GameUpdateType.FrenteEvent &&
        (u as FrenteEventUpdate).kind === "debt_unstable",
    ) as FrenteEventUpdate | undefined;
    expect(tierEvent?.points?.[0]).toBe(2);
  });

  test("at collapse tier riots raze buildings and the treasury flees", async () => {
    await creditGame({ enabled: true, repayMinutes: 5 });
    for (let i = 0; i < 6; i++) {
      borrower.buildUnit(UnitType.City, game.ref(10 + i * 3, 15), {}, true);
    }
    const seen = recordUpdates();
    game.addExecution(new DebtExecution(borrower, "borrow", 5_000_000));
    executeTicks(game, 1);
    const troops = borrower.troops();
    borrower.setGold(1_000_000n);
    executeTicks(game, INSTABILITY_UNREST_INTERVAL + 2);
    const riot = seen.find(
      (u) =>
        u.type === GameUpdateType.FrenteEvent &&
        (u as FrenteEventUpdate).kind === "debt_unrest",
    ) as FrenteEventUpdate | undefined;
    expect(riot).toBeDefined();
    expect(riot?.points?.[2]).toBe(2);
    expect(riot?.points?.[3]).toBeGreaterThan(0);
    expect(borrower.units(UnitType.City).length).toBe(4);
    // Desertion every 5 s at 5%: three rounds cost well over 10% of the army.
    expect(borrower.troops()).toBeLessThan(troops * 0.9);
  });

  test("defaulting while heavily indebted unleashes a catastrophe that sinks the country", async () => {
    await creditGame({ enabled: true, repayMinutes: 5 });
    // Build structures inside borrower's territory so we verify they collapse.
    for (let i = 0; i < 6; i++) {
      borrower.buildUnit(UnitType.City, game.ref(10 + i * 3, 15), {}, true);
    }
    const seen = recordUpdates();
    // Borrow maximum possible (~100% of 1M limit => instability = 100).
    game.addExecution(new DebtExecution(borrower, "borrow", 5_000_000));
    executeTicks(game, 1);
    borrower.removeGold(borrower.gold());

    const tilesBefore = borrower.numTilesOwned();
    const structsBefore = borrower.units(UnitType.City).length;
    expect(structsBefore).toBe(6);

    executeTicks(game, REPAY_TICKS - 1);
    const troopsBefore = borrower.troops();
    const tilesRightBefore = borrower.numTilesOwned();
    executeTicks(game, 3);

    const account = borrower.debtAccount();
    expect(account.defaulted).toBe(true);

    const catEvent = seen.find(
      (u) =>
        u.type === GameUpdateType.FrenteEvent &&
        (u as FrenteEventUpdate).kind === "debt_catastrophe",
    ) as FrenteEventUpdate | undefined;
    expect(catEvent).toBeDefined();
    expect(catEvent?.tile).not.toBeNull();
    // Territory collapsed massively (~85% of remaining land lost).
    expect(borrower.numTilesOwned()).toBeLessThan(tilesRightBefore * 0.25);
    expect(borrower.numTilesOwned()).toBeLessThan(tilesBefore * 0.25);
    // Nearly the entire army deserted (~95%).
    expect(borrower.troops()).toBeLessThan(troopsBefore * 0.15);
    // Structures were largely wiped out.
    expect(borrower.units(UnitType.City).length).toBeLessThan(structsBefore);
  });

  test("higher debt triggers a worse catastrophe than moderate unstable debt", async () => {
    // Moderate unstable (~60% of 1M limit => ~20 instability)
    await creditGame({ enabled: true, repayMinutes: 5 });
    game.addExecution(new DebtExecution(borrower, "borrow", 520_000));
    executeTicks(game, 1);
    borrower.removeGold(borrower.gold());
    const tilesBeforeLow = borrower.numTilesOwned();
    executeTicks(game, REPAY_TICKS + 3);
    const remainingLowRatio = borrower.numTilesOwned() / tilesBeforeLow;

    // Maximum unstable (100% of 1M limit => 100 instability)
    await creditGame({ enabled: true, repayMinutes: 5 });
    game.addExecution(new DebtExecution(borrower, "borrow", 5_000_000));
    executeTicks(game, 1);
    borrower.removeGold(borrower.gold());
    const tilesBeforeMax = borrower.numTilesOwned();
    executeTicks(game, REPAY_TICKS + 3);
    const remainingMaxRatio = borrower.numTilesOwned() / tilesBeforeMax;

    expect(remainingLowRatio).toBeLessThan(0.8);
    expect(remainingMaxRatio).toBeLessThan(remainingLowRatio);
  });
});
