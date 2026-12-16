import { TileRef } from "@openfront/engine-api/game/GameMap";
import { Structures, UnitType } from "@openfront/engine-api/game/GameTypes";
import { GameUpdateType } from "@openfront/engine-api/game/GameUpdates";
import type { CatastropheProfile } from "@openfront/engine-lib/configuration/DebtRules";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { zInt } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import {
  applyDefault,
  catastropheProfile,
  checkDeadlines,
  DEBT_FLIGHT_INSTABILITY,
  DEBT_RIOT_INSTABILITY,
  DEBT_WRECK_INSTABILITY,
  debtAccountIsClear,
  debtDesertion,
  debtGoldFlightPercent,
  debtInstability,
  debtTier,
  emptyDebtAccount,
  GARNISH_EVERY_TICKS,
  GARNISH_PERCENT,
  INSTABILITY_TICK_INTERVAL,
  INSTABILITY_UNREST_INTERVAL,
  nextLoan,
  repay,
  stillNeeded,
  totalDebt,
} from "../game/FrenteDebt";
import { Execution, Game, Player } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import { frenteEvent, spawnBlastFx } from "./StrikeUtil";

/** How often every client hears who owes what. */
const BROADCAST_TICKS = 10;

/** Active mobile military/trade units that can mutiny or be scuttled in collapse. */
const CATASTROPHE_MILITARY_UNITS: readonly UnitType[] = [
  UnitType.Warship,
  UnitType.AircraftCarrier,
  UnitType.Submarine,
  UnitType.Fighter,
  UnitType.CargoPlane,
  UnitType.TradeShip,
  UnitType.TransportShip,
];

/**
 * Frente Orbital — runs credit when the game has it on:
 * - tracks each indebted nation's instability (> 50% of its credit limit)
 *   and announces every tier it climbs (see DebtRules.debtTier);
 * - applies progressive instability penalties: troop desertion every 5 s,
 *   and riots every 15 s from tier 2 (border secession, then wrecked and
 *   razed buildings and capital flight);
 * - checks every loan's deadline and defaults nations that miss one:
 *   - safe zone (<= 50% limit): moderate bankruptcy;
 *   - unstable zone (> 50% limit): escalating national catastrophe that sinks
 *     the country (massive territory collapse, structure and fleet destruction,
 *     near-total army desertion, broken alliances, and economic crisis);
 * - garnishes the treasury of defaulted nations and broadcasts debt state.
 */
export class DebtLedgerExecution implements Execution {
  private mg: Game;
  private lastBroadcast = -1000;

  init(mg: Game, _ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    const cfg = this.mg.config().debt();
    if (!cfg.enabled) return;
    let changed = false;
    for (const p of this.mg.players()) {
      const account = p.debtAccount();
      if (debtAccountIsClear(account)) continue;
      if (!p.isAlive()) {
        if (account.loans.length > 0 || account.penaltyDebt > 0n) {
          // The dead owe nothing (and keep their bad name).
          const defaulted = account.defaulted;
          Object.assign(account, emptyDebtAccount(), { defaulted });
          changed = true;
        }
        continue;
      }
      const result = checkDeadlines(account, ticks, cfg.repayTicks);
      if (result === "default") {
        this.default(p, ticks);
        changed = true;
      } else {
        for (const loan of result) {
          frenteEvent(
            this.mg,
            "debt_warning",
            p,
            null,
            null,
            stillNeeded(loan).toString(),
          );
        }
      }
      // Ongoing instability while holding active debt above 50% of the limit.
      if (account.loans.length > 0 && p.isAlive()) {
        const limit = this.mg.config().debtLimit(p.numTilesOwned());
        const inst = debtInstability(totalDebt(account), limit);
        const tier = debtTier(inst);
        if (tier > account.warnedTier) {
          // Each tier climbed is announced (points[0] = the tier).
          account.warnedTier = tier;
          account.unstableWarned = true;
          frenteEvent(this.mg, "debt_unstable", p, null, null, String(inst), [
            tier,
          ]);
          changed = true;
        } else if (tier === 0 && account.warnedTier > 0) {
          account.warnedTier = 0;
          account.unstableWarned = false;
          changed = true;
        }
        if (inst > 0 && ticks % INSTABILITY_TICK_INTERVAL === 0) {
          const desert = debtDesertion(p.troops(), inst);
          if (desert > 0) p.removeTroops(desert);
        }
        if (
          inst >= DEBT_RIOT_INSTABILITY &&
          ticks % INSTABILITY_UNREST_INTERVAL === 0
        ) {
          this.applyUnrest(p, inst, ticks);
          changed = true;
        }
      }
      if (account.penaltyDebt > 0n && ticks % GARNISH_EVERY_TICKS === 0) {
        const take = (p.gold() * GARNISH_PERCENT) / 100n;
        const paid = repay(account, take);
        p.removeGold(paid);
        if (paid > 0n) changed = true;
      }
    }
    if (changed || ticks - this.lastBroadcast >= BROADCAST_TICKS) {
      this.broadcast(ticks);
    }
  }

  /**
   * Riots (instability >= DEBT_RIOT_INSTABILITY, debt > 62.5% of the limit):
   * border land secedes to neutral; from DEBT_WRECK_INSTABILITY a building
   * loses a level; from DEBT_FLIGHT_INSTABILITY two buildings are hit (one at
   * level 1 is razed) and part of the treasury flees the country. Sends
   * "debt_unrest" with points [radius, tiles lost, buildings hit, gold fled].
   */
  private applyUnrest(p: Player, inst: number, ticks: number): void {
    const mg = this.mg;
    const rand = new PseudoRandom((ticks * 31 + p.smallID() * 17) | 0);
    const lost: TileRef[] = [];
    if (p.numTilesOwned() > 20) {
      const borders = Array.from(p.borderTiles()).sort((a, b) => a - b);
      const maxLose = Math.floor(p.numTilesOwned() / 8);
      const count = Math.min(
        borders.length,
        maxLose,
        Math.max(3, Math.floor((borders.length * inst) / 400)),
      );
      shuffleInPlace(borders, rand);
      for (let i = 0; i < count; i++) {
        const t = borders[i];
        if (mg.owner(t) === p) {
          p.relinquish(t);
          lost.push(t);
        }
      }
    }
    let focusTile: TileRef | null = lost.length > 0 ? lost[0] : null;
    let hit = 0;
    if (inst >= DEBT_WRECK_INSTABILITY) {
      const structs = p
        .units(Structures.types)
        .filter((u) => u.isActive())
        .sort((a, b) => a.id() - b.id());
      const hits = inst >= DEBT_FLIGHT_INSTABILITY ? 2 : 1;
      for (let i = 0; i < hits && structs.length > 0; i++) {
        const [victim] = structs.splice(rand.nextInt(0, structs.length), 1);
        focusTile ??= victim.tile();
        victim.decreaseLevel();
        hit++;
      }
    }
    let fled = 0n;
    const flight = debtGoldFlightPercent(inst);
    if (flight > 0) {
      fled = (p.gold() * BigInt(flight)) / 100n;
      if (fled > 0n) p.removeGold(fled);
    }
    if (lost.length > 0) {
      spawnBlastFx(
        mg,
        p,
        lost,
        Math.min(14, 2 + Math.floor(inst / 8)),
        (ticks * 577 + p.smallID()) | 0,
      );
    }
    const radius = Math.min(24, 6 + Math.floor(inst / 6));
    frenteEvent(mg, "debt_unrest", p, null, focusTile, String(inst), [
      radius,
      lost.length,
      hit,
      Number(fled),
    ]);
  }

  /**
   * Missed a deadline: safe-zone debt incurs moderate bankruptcy; unstable
   * debt (> 50% of credit limit) triggers a catastrophe that sinks the nation.
   */
  private default(p: Player, ticks: number): void {
    const account = p.debtAccount();
    const limit = this.mg.config().debtLimit(p.numTilesOwned());
    const inst = debtInstability(totalDebt(account), limit);
    const profile = catastropheProfile(inst);
    const owed = applyDefault(account, BigInt(profile.surchargePercent));
    // Everything in the treasury goes to the creditors at once…
    p.removeGold(repay(account, p.gold()));
    // …and troops desert (30% in safe zone, 70%–98% in unstable catastrophe).
    p.removeTroops(Math.floor((p.troops() * profile.troopLossPercent) / 100));
    if (!profile.catastrophic) {
      frenteEvent(this.mg, "debt_default", p, null, null, owed.toString());
      return;
    }
    this.sinkCountry(p, inst, profile, owed, ticks);
  }

  /**
   * National collapse from defaulting on unstable debt: outer territory
   * crumbles back into neutral land, structures and fleets are destroyed,
   * alliances break, and a severe economic crisis hits the remnant.
   */
  private sinkCountry(
    p: Player,
    inst: number,
    profile: CatastropheProfile,
    owed: bigint,
    ticks: number,
  ): void {
    const mg = this.mg;
    const tiles = Array.from(p.tiles());
    let centerTile: TileRef | null = null;
    let lostTiles: TileRef[] = [];

    if (tiles.length > 0) {
      let sumX = 0;
      let sumY = 0;
      for (const t of tiles) {
        sumX += mg.x(t);
        sumY += mg.y(t);
      }
      const cx = Math.floor(sumX / tiles.length);
      const cy = Math.floor(sumY / tiles.length);

      let bestDist = Infinity;
      for (const t of tiles) {
        const dx = mg.x(t) - cx;
        const dy = mg.y(t) - cy;
        const d2 = dx * dx + dy * dy;
        if (
          d2 < bestDist ||
          (d2 === bestDist && (centerTile === null || t < centerTile))
        ) {
          bestDist = d2;
          centerTile = t;
        }
      }

      const ox = mg.x(centerTile!);
      const oy = mg.y(centerTile!);
      tiles.sort((a, b) => {
        const dax = mg.x(a) - ox;
        const day = mg.y(a) - oy;
        const dbx = mg.x(b) - ox;
        const dby = mg.y(b) - oy;
        const diff = dbx * dbx + dby * dby - (dax * dax + day * day);
        return diff !== 0 ? diff : b - a;
      });

      const minKeep = Math.min(tiles.length, 5);
      const maxLose = Math.max(0, tiles.length - minKeep);
      const tilesToLose = Math.min(
        maxLose,
        Math.floor((tiles.length * profile.tileLossPercent) / 100),
      );
      lostTiles = tiles.slice(0, tilesToLose);
      for (const t of lostTiles) {
        if (mg.owner(t) === p) p.relinquish(t);
      }
    }

    const rand = new PseudoRandom((ticks * 131 + p.smallID() * 29) | 0);

    // Destroy structures on lost land and collapse a share of the rest.
    const structs = p
      .units(Structures.types)
      .filter((u) => u.isActive())
      .sort((a, b) => a.id() - b.id());
    const targetStructLoss = Math.floor(
      (structs.length * profile.structureLossPercent) / 100,
    );
    let destroyedStructs = 0;
    const survivingStructs = [];
    for (const u of structs) {
      const carrierRailgun =
        u.type() === UnitType.Railgun && u.targetUnit() !== undefined;
      if (!carrierRailgun && mg.owner(u.tile()) !== p) {
        u.delete(true);
        destroyedStructs++;
      } else {
        survivingStructs.push(u);
      }
    }
    shuffleInPlace(survivingStructs, rand);
    for (const u of survivingStructs) {
      if (destroyedStructs < targetStructLoss) {
        u.delete(true);
        destroyedStructs++;
      } else if (u.level() > 1) {
        u.decreaseLevel();
      }
    }

    // Mutiny / scuttling of active naval, air and trade units.
    const military = p
      .units(CATASTROPHE_MILITARY_UNITS)
      .filter((u) => u.isActive())
      .sort((a, b) => a.id() - b.id());
    const targetUnitLoss = Math.floor(
      (military.length * profile.unitLossPercent) / 100,
    );
    shuffleInPlace(military, rand);
    for (let i = 0; i < targetUnitLoss; i++) {
      military[i].delete(true);
    }

    // Allies abandon a collapsing state.
    if (profile.breakAlliances) {
      p.removeAllAlliances();
    }

    // Inflict an economic crisis on the ruined remnant when weather is active.
    const weather = mg.frenteWeather();
    if (
      weather !== null &&
      profile.crisisTicks > 0 &&
      !weather.inCrisis(p.smallID())
    ) {
      weather.crises.push({
        player: p.smallID(),
        endTick: ticks + profile.crisisTicks,
      });
    }

    // Explosions erupting across the collapsing territory.
    if (lostTiles.length > 0) {
      spawnBlastFx(
        mg,
        p,
        lostTiles,
        Math.min(40, 12 + Math.floor(inst / 3)),
        (ticks * 997 + p.smallID()) | 0,
      );
    }

    const radius = Math.min(
      90,
      Math.max(16, Math.floor(Math.sqrt(Math.max(1, tiles.length)) * 0.8)),
    );
    frenteEvent(mg, "debt_catastrophe", p, null, centerTile, owed.toString(), [
      radius,
      inst,
      profile.tileLossPercent,
    ]);
  }

  private broadcast(ticks: number): void {
    this.lastBroadcast = ticks;
    const players: {
      player: number;
      debt: number;
      nextDue: number;
      nextNeed: number;
      defaulted: boolean;
      instability: number;
    }[] = [];
    for (const p of this.mg.players()) {
      const account = p.debtAccount();
      if (debtAccountIsClear(account)) continue;
      const next = nextLoan(account);
      const debt = totalDebt(account);
      const instability = p.isAlive()
        ? debtInstability(debt, this.mg.config().debtLimit(p.numTilesOwned()))
        : 0;
      players.push({
        player: p.smallID(),
        debt: Number(debt),
        nextDue: next?.dueTick ?? -1,
        nextNeed: next === null ? 0 : Number(stillNeeded(next)),
        defaulted: account.defaulted,
        instability,
      });
    }
    this.mg.addUpdate({ type: GameUpdateType.FrenteDebt, players });
  }

  isActive(): boolean {
    return true;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(_w: SnapshotWriter): ExecRecord {
    return DebtLedgerExecutionSnapshot.write({
      initialized: this.mg !== undefined,
      lastBroadcast: this.lastBroadcast,
    });
  }

  restoreSnapshot(s: DebtLedgerState, r: SnapshotReader): void {
    if (s.initialized) this.mg = r.game;
    this.lastBroadcast = s.lastBroadcast;
  }
}

function shuffleInPlace<T>(arr: T[], rand: PseudoRandom): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rand.nextInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

const DebtLedgerStateSchema = z.object({
  initialized: z.boolean(),
  lastBroadcast: zInt(),
});
type DebtLedgerState = z.infer<typeof DebtLedgerStateSchema>;

export const DebtLedgerExecutionSnapshot = execSnapshotType({
  name: "DebtLedger",
  version: 1,
  schema: DebtLedgerStateSchema,
  cls: () => DebtLedgerExecution,
});
