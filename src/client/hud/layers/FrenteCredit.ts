import { GameUpdateType } from "@openfront/engine-api/game/GameUpdates";
import {
  catastropheProfile,
  DEBT_SAFE_THRESHOLD_PERCENT,
  debtIncomePercent,
  debtInstability,
  loanInterestPercent,
  maxPrincipalToCap,
  maxSafePrincipal,
} from "@openfront/engine-lib/configuration/DebtRules";
import { renderNumber } from "@openfront/engine-lib/Format";
import { EventBus } from "@openfront/shared/EventBus";
import { html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { Controller } from "../../Controller";
import { SendDebtIntentEvent } from "../../Transport";
import { translateText } from "../../Utils";
import { GameView } from "../../view";

/** Deadline counts as close under this (ticks): the button flashes. */
const URGENT_TICKS = 600;

interface MyDebt {
  debt: number;
  nextDue: number;
  nextNeed: number;
  defaulted: boolean;
  instability: number;
}

const NO_DEBT: MyDebt = {
  debt: 0,
  nextDue: -1,
  nextNeed: 0,
  defaulted: false,
  instability: 0,
};

/**
 * Frente Orbital — the credit panel (games with credit on). Borrow gold
 * against your land, up to Config.debtLimit:
 * - up to 50% of the limit is safe (10% interest, no ongoing penalties);
 * - above 50% becomes increasingly unstable (up to 35% interest, income drag,
 *   desertion, border unrest, and a country-sinking catastrophe on default).
 */
@customElement("frente-credit")
export class FrenteCredit extends LitElement implements Controller {
  public game: GameView;
  public eventBus: EventBus;

  @state() private open = false;
  @state() private mine: MyDebt = NO_DEBT;
  @state() private tickNow = 0;

  createRenderRoot() {
    return this;
  }

  init() {
    this.open = false;
    this.mine = NO_DEBT;
  }

  private enabled(): boolean {
    return this.game?.config().gameConfig().debt?.enabled === true;
  }

  tick() {
    if (!this.game || !this.enabled()) return;
    const me = this.game.myPlayer();
    const updates = this.game.updatesSinceLastTick();
    for (const u of updates?.[GameUpdateType.FrenteDebt] ?? []) {
      const row = u.players.find((p) => p.player === me?.smallID());
      this.mine =
        row === undefined
          ? NO_DEBT
          : { ...row, instability: row.instability ?? 0 };
    }
    this.tickNow = this.game.ticks();
  }

  private send(action: "borrow" | "repay", amount: number) {
    if (amount <= 0) return;
    this.eventBus.emit(new SendDebtIntentEvent(action, amount));
  }

  private repayMinutes(): number {
    return this.game.config().gameConfig().debt?.repayMinutes ?? 5;
  }

  private secondsLeft(): number {
    if (this.mine.nextDue < 0) return -1;
    return Math.max(0, Math.ceil((this.mine.nextDue - this.tickNow) / 10));
  }

  render() {
    if (!this.game || !this.enabled() || this.game.inSpawnPhase()) {
      return nothing;
    }
    const me = this.game.myPlayer();
    if (me === null || !me.isAlive()) return nothing;
    const left = this.secondsLeft();
    const limit = this.game.config().debtLimit(me.numTilesOwned());
    const inst = debtInstability(BigInt(Math.round(this.mine.debt)), limit);
    const urgent =
      this.mine.nextNeed > 0 &&
      this.mine.nextDue >= 0 &&
      this.mine.nextDue - this.tickNow <= URGENT_TICKS;
    const critical = inst >= 50;
    const tone = this.mine.defaulted
      ? "border-red-500/70 text-red-200"
      : urgent || critical
        ? "animate-pulse border-red-400/80 text-red-100"
        : inst > 0
          ? "border-orange-400/75 text-orange-100"
          : this.mine.debt > 0
            ? "border-emerald-400/60 text-emerald-100"
            : "border-amber-400/30 text-amber-100";
    return html`
      <button
        class="fixed left-2 top-[52%] z-[60] flex items-center gap-1 rounded-lg border bg-slate-900/80 px-2 py-1 text-xs font-bold shadow hover:bg-slate-800 ${tone}"
        title=${translateText("frente.debt.title")}
        @click=${() => (this.open = !this.open)}
      >
        🏦 ${translateText("frente.debt.button")}
        ${
          this.mine.debt > 0
            ? html`<span class="ml-1 font-mono"
                >−${renderNumber(this.mine.debt)}</span
              >`
            : nothing
        }
        ${
          inst > 0 && !this.mine.defaulted
            ? html`<span class="ml-1 font-mono text-red-300">⚠️${inst}%</span>`
            : nothing
        }
        ${
          left >= 0 && this.mine.nextNeed > 0
            ? html`<span class="ml-1 font-mono">⏳${clock(left)}</span>`
            : nothing
        }
      </button>
      ${this.open ? this.renderPanel(me.gold(), me.numTilesOwned(), left) : nothing}
    `;
  }

  private renderPanel(gold: bigint, tiles: number, left: number) {
    const limitBig = this.game.config().debtLimit(tiles);
    const debtBig = BigInt(Math.max(0, Math.round(this.mine.debt)));
    const limit = Number(limitBig);
    const debt = this.mine.debt;
    const canBorrowBig = this.mine.defaulted
      ? 0n
      : maxPrincipalToCap(debtBig, limitBig, limitBig);
    const safeBorrowBig = this.mine.defaulted
      ? 0n
      : maxSafePrincipal(debtBig, limitBig);
    const canBorrow = Number(canBorrowBig);
    const safeBorrow = Number(safeBorrowBig);
    const inst = debtInstability(debtBig, limitBig);
    const incomePenalty = 100 - debtIncomePercent(inst);
    const cat = catastropheProfile(inst);
    const safeCap = Math.floor((limit * DEBT_SAFE_THRESHOLD_PERCENT) / 100);
    const toSafe = Math.max(0, Math.ceil(debt - safeCap));

    const myGold = Number(gold);
    const used = limit > 0 ? Math.min(1, debt / limit) : 0;
    const minutes = this.repayMinutes();
    const btn =
      "flex flex-col items-center justify-center rounded-md border px-2 py-1 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-35";
    const safeBtn = `${btn} border-emerald-400/50 bg-emerald-500/20 hover:bg-emerald-500/35`;
    const warnBtn = `${btn} border-orange-400/55 bg-orange-500/20 hover:bg-orange-500/35`;
    const dangerBtn = `${btn} border-red-400/60 bg-red-500/25 hover:bg-red-500/40`;
    const repayBtn = `${btn} border-emerald-400/50 bg-emerald-500/20 hover:bg-emerald-500/35`;

    // Three borrow presets: keep a dedicated "up to 50% safe" option whenever
    // safe room remains; once past 50%, offer 25% / 50% / 100% of remaining room.
    const borrowChoices: { amount: number; tag: string }[] =
      safeBorrow > 0
        ? [
            {
              amount: Math.max(1, Math.floor(safeBorrow / 2)),
              tag: translateText("frente.debt.tag_safe"),
            },
            {
              amount: safeBorrow,
              tag: translateText("frente.debt.tag_safe_max"),
            },
            {
              amount: canBorrow,
              tag: translateText("frente.debt.tag_danger"),
            },
          ]
        : [
            {
              amount: Math.floor(canBorrow * 0.25),
              tag: translateText("frente.debt.tag_danger"),
            },
            {
              amount: Math.floor(canBorrow * 0.5),
              tag: translateText("frente.debt.tag_danger"),
            },
            {
              amount: canBorrow,
              tag: translateText("frente.debt.tag_danger"),
            },
          ];

    const barColor =
      inst >= 50 ? "bg-red-500" : inst > 0 ? "bg-orange-400" : "bg-emerald-400";

    return html`<div
      class="fixed inset-0 z-[9000] flex items-center justify-center bg-black/55 p-3"
      @click=${(e: Event) => {
        if (e.target === e.currentTarget) this.open = false;
      }}
    >
      <div
        class="flex max-h-[90dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-xl border border-white/15 bg-slate-900/95 p-4 text-white shadow-2xl"
      >
        <div class="flex items-center justify-between">
          <h3 class="text-lg font-bold">
            🏦 ${translateText("frente.debt.title")}
          </h3>
          <span class="text-sm text-amber-300">💰 ${renderNumber(myGold)}</span>
          <button
            class="h-7 w-7 rounded-full bg-white/10 hover:bg-white/20"
            @click=${() => (this.open = false)}
          >
            ✕
          </button>
        </div>

        ${
          this.mine.defaulted
            ? html`<div
                class="rounded-lg border border-red-500/60 bg-red-900/40 p-2 text-xs text-red-100"
              >
                <b>${translateText("frente.debt.defaulted_title")}</b>
                <p>${translateText("frente.debt.defaulted_body")}</p>
              </div>`
            : nothing
        }

        <div>
          <div class="flex justify-between text-xs text-white/70">
            <span>${translateText("frente.debt.owed")}</span>
            <span class="font-mono"
              >${renderNumber(debt)} / ${renderNumber(limit)}</span
            >
          </div>
          <div class="relative mt-1 h-2.5 overflow-hidden rounded bg-white/10">
            <div
              class="h-full transition-all ${barColor}"
              style="width:${Math.round(used * 100)}%"
            ></div>
            <div
              class="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-white/80"
              style="left:${DEBT_SAFE_THRESHOLD_PERCENT}%"
              title=${translateText("frente.debt.safe_line")}
            ></div>
          </div>
          <div class="mt-0.5 flex justify-between text-[10px] text-white/55">
            <span>${translateText("frente.debt.safe_zone")}</span>
            <span>50%</span>
            <span class="text-red-300/80"
              >${translateText("frente.debt.unstable_zone")}</span
            >
          </div>
        </div>

        ${
          !this.mine.defaulted && debt > 0
            ? inst === 0
              ? html`<div
                  class="rounded-lg border border-emerald-400/40 bg-emerald-500/10 p-2 text-xs text-emerald-100"
                >
                  ✓ ${translateText("frente.debt.status_safe")}
                </div>`
              : html`<div
                  class="rounded-lg border p-2 text-xs ${
                    inst >= 50
                      ? "border-red-500/70 bg-red-900/35 text-red-100"
                      : "border-orange-400/60 bg-orange-900/30 text-orange-100"
                  }"
                >
                  <div class="flex justify-between font-bold">
                    <span
                      >⚠️ ${translateText("frente.debt.status_unstable")}</span
                    >
                    <span class="font-mono">${inst}%</span>
                  </div>
                  <p class="mt-1 text-[11px] opacity-90">
                    ${translateText("frente.debt.instability_effects", {
                      income: incomePenalty,
                      land: cat.tileLossPercent,
                      troops: cat.troopLossPercent,
                    })}
                  </p>
                </div>`
            : nothing
        }
        ${
          left >= 0
            ? html`<div
                class="rounded-lg border p-2 text-xs ${
                  this.mine.nextNeed > 0
                    ? "border-red-400/50 bg-red-500/10"
                    : "border-emerald-400/50 bg-emerald-500/10"
                }"
              >
                <div class="flex justify-between">
                  <span>${translateText("frente.debt.next_deadline")}</span>
                  <span class="font-mono font-bold">⏳ ${clock(left)}</span>
                </div>
                <div class="flex justify-between">
                  <span>${translateText("frente.debt.still_needed")}</span>
                  <span class="font-mono font-bold"
                    >${
                      this.mine.nextNeed > 0
                        ? renderNumber(this.mine.nextNeed)
                        : "✓"
                    }</span
                  >
                </div>
              </div>`
            : nothing
        }

        <div>
          <div class="mb-1 text-xs font-bold uppercase text-amber-200">
            ${translateText("frente.debt.borrow")}
            <span class="font-normal normal-case text-white/60"
              >(${translateText("frente.debt.available", {
                amount: renderNumber(canBorrow),
              })})</span
            >
          </div>
          <div class="grid grid-cols-3 gap-2">
            ${borrowChoices.map((c) => {
              const amtBig = BigInt(Math.max(0, c.amount));
              const rate = Number(
                loanInterestPercent(debtBig, amtBig, limitBig),
              );
              const risky = rate > 10;
              const cls = risky ? (rate >= 25 ? dangerBtn : warnBtn) : safeBtn;
              return html`<button
                class=${cls}
                ?disabled=${canBorrow <= 0 || c.amount <= 0}
                @click=${() => this.send("borrow", c.amount)}
              >
                <span>+${renderNumber(c.amount)}</span>
                <span class="text-[10px] font-normal opacity-80"
                  >${c.tag} · ${rate}%</span
                >
              </button>`;
            })}
          </div>
        </div>

        <div>
          <div class="mb-1 text-xs font-bold uppercase text-emerald-200">
            ${translateText("frente.debt.repay")}
          </div>
          <div class="grid ${toSafe > 0 ? "grid-cols-2" : "grid-cols-3"} gap-2">
            ${
              toSafe > 0
                ? html`<button
                    class=${repayBtn}
                    ?disabled=${myGold <= 0}
                    @click=${() => this.send("repay", toSafe)}
                  >
                    <span>${translateText("frente.debt.repay_safe")}</span>
                    <span class="text-[10px] font-normal opacity-80"
                      >${renderNumber(toSafe)}</span
                    >
                  </button>`
                : nothing
            }
            <button
              class=${repayBtn}
              ?disabled=${this.mine.nextNeed <= 0 || myGold <= 0}
              @click=${() => this.send("repay", this.mine.nextNeed)}
            >
              ${translateText("frente.debt.repay_needed")}
            </button>
            <button
              class=${repayBtn}
              ?disabled=${debt <= 0 || myGold <= 0}
              @click=${() => this.send("repay", Math.ceil(debt / 2))}
            >
              ${translateText("frente.debt.repay_half")}
            </button>
            <button
              class=${repayBtn}
              ?disabled=${debt <= 0 || myGold <= 0}
              @click=${() => this.send("repay", debt)}
            >
              ${translateText("frente.debt.repay_all")}
            </button>
          </div>
        </div>

        <p class="text-[11px] leading-snug text-white/60">
          ${translateText("frente.debt.rules", { minutes })}
        </p>
      </div>
    </div>`;
  }
}

function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
