import {
  FrenteEventUpdate,
  GameUpdateType,
} from "@openfront/engine-api/game/GameUpdates";
import {
  catastropheProfile,
  DEBT_FLIGHT_INSTABILITY,
  DEBT_RIOT_INSTABILITY,
  DEBT_SAFE_THRESHOLD_PERCENT,
  DEBT_WRECK_INSTABILITY,
  debtGoldFlightPercent,
  debtIncomePercent,
  debtInstability,
  debtTier,
  DebtTier,
  DESERTION_PER_10K_PER_INSTABILITY,
  loanInterestPercent,
  maxPrincipalToCap,
  maxSafePrincipal,
  owedFor,
} from "@openfront/engine-lib/configuration/DebtRules";
import { renderNumber } from "@openfront/engine-lib/Format";
import { EventBus } from "@openfront/shared/EventBus";
import { html, LitElement, nothing, TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import { Controller } from "../../Controller";
import { SendDebtIntentEvent } from "../../Transport";
import { translateText } from "../../Utils";
import { GameView } from "../../view";

/** Deadline counts as close under this (ticks): the button flashes. */
const URGENT_TICKS = 600;
/** How long a risky loan waits for its second click (ms). */
const CONFIRM_MS = 3000;
/** How long the red flash of a riot on your land lasts (ms). */
const RIOT_FLASH_MS = 1100;
/** How long the national-collapse banner stays up (ms). */
const COLLAPSE_MS = 5500;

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

/** Look of each tier: 0 stable … 4 imminent collapse. */
const TIER_LOOK: Record<
  DebtTier,
  { icon: string; text: string; border: string; bg: string; bar: string }
> = {
  0: {
    icon: "🛡️",
    text: "text-emerald-200",
    border: "border-emerald-400/60",
    bg: "bg-emerald-500/10",
    bar: "bg-emerald-400",
  },
  1: {
    icon: "⚠️",
    text: "text-amber-200",
    border: "border-amber-400/70",
    bg: "bg-amber-500/10",
    bar: "bg-amber-400",
  },
  2: {
    icon: "🔥",
    text: "text-orange-200",
    border: "border-orange-500/80",
    bg: "bg-orange-600/15",
    bar: "bg-orange-500",
  },
  3: {
    icon: "🚨",
    text: "text-red-200",
    border: "border-red-500/90",
    bg: "bg-red-700/25",
    bar: "bg-red-500",
  },
  4: {
    icon: "☠️",
    text: "text-rose-100",
    border: "border-rose-500",
    bg: "bg-rose-900/45",
    bar: "bg-rose-600",
  },
};

/** Where each tier starts on the debt / limit gauge (fraction of the limit). */
const ZONES: { from: number; to: number; cls: string }[] = [
  { from: 0, to: 0.5, cls: "bg-emerald-500/35" },
  { from: 0.5, to: 0.625, cls: "bg-amber-500/40" },
  { from: 0.625, to: 0.75, cls: "bg-orange-500/45" },
  { from: 0.75, to: 0.875, cls: "bg-red-600/50" },
  { from: 0.875, to: 1, cls: "bg-rose-700/60" },
];

const t = (key: string, params?: Record<string, string | number>) =>
  translateText(`frente.debt.${key}`, params);

/**
 * Frente Orbital — the credit panel (games with credit on). Borrow gold
 * against your land, up to Config.debtLimit. Up to 50% of the limit is safe;
 * past it the nation climbs four tiers of instability (see DebtRules): the
 * panel shows which penalties hit now and which come next, previews each loan
 * before it is taken, and the screen itself reddens as the country slides
 * toward collapse.
 */
@customElement("frente-credit")
export class FrenteCredit extends LitElement implements Controller {
  public game: GameView;
  public eventBus: EventBus;

  @state() private open = false;
  @state() private mine: MyDebt = NO_DEBT;
  @state() private tickNow = 0;
  /** Loan slider, per mille of what can be borrowed. */
  @state() private pick = 0;
  @state() private confirmUntil = 0;
  @state() private riotAt = 0;
  @state() private collapseAt = 0;
  @state() private collapseLand = 0;

  createRenderRoot() {
    return this;
  }

  init() {
    this.open = false;
    this.mine = NO_DEBT;
    this.riotAt = 0;
    this.collapseAt = 0;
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
    for (const e of updates?.[GameUpdateType.FrenteEvent] ?? []) {
      this.onEvent(e, me?.smallID());
    }
    this.tickNow = this.game.ticks();
  }

  private onEvent(e: FrenteEventUpdate, me: number | undefined) {
    if (me === undefined || e.player !== me) return;
    if (e.kind === "debt_unrest") this.riotAt = Date.now();
    if (e.kind === "debt_catastrophe") {
      this.collapseAt = Date.now();
      this.collapseLand = e.points?.[2] ?? 0;
      this.open = false;
    }
  }

  private send(action: "borrow" | "repay", amount: number) {
    if (amount <= 0) return;
    this.eventBus.emit(new SendDebtIntentEvent(action, Math.ceil(amount)));
  }

  private repayTicks(): number {
    return (this.game.config().gameConfig().debt?.repayMinutes ?? 5) * 600;
  }

  private secondsLeft(): number {
    if (this.mine.nextDue < 0) return -1;
    return Math.max(0, Math.ceil((this.mine.nextDue - this.tickNow) / 10));
  }

  private toggle() {
    this.open = !this.open;
    if (!this.open) return;
    // Open on the biggest loan that stays safe (or nothing if none does).
    const me = this.game.myPlayer();
    if (me === null) return;
    const limit = this.game.config().debtLimit(me.numTilesOwned());
    const debt = BigInt(Math.max(0, Math.round(this.mine.debt)));
    const can = maxPrincipalToCap(debt, limit, limit);
    const safe = maxSafePrincipal(debt, limit);
    this.pick = can > 0n ? Number((safe * 1000n) / can) : 0;
    this.confirmUntil = 0;
  }

  render() {
    if (!this.game || !this.enabled() || this.game.inSpawnPhase()) {
      return nothing;
    }
    const me = this.game.myPlayer();
    if (me === null || !me.isAlive()) return nothing;
    const limit = this.game.config().debtLimit(me.numTilesOwned());
    const inst = this.mine.defaulted
      ? 0
      : debtInstability(BigInt(Math.round(this.mine.debt)), limit);
    const tier = debtTier(inst);
    const left = this.secondsLeft();
    const urgent =
      this.mine.nextNeed > 0 &&
      this.mine.nextDue >= 0 &&
      this.mine.nextDue - this.tickNow <= URGENT_TICKS;
    return html`
      ${STYLE} ${this.renderScreenFx(tier, inst)}
      ${this.renderButton(limit, tier, inst, left, urgent)}
      ${
        this.open
          ? this.renderPanel(me.gold(), limit, tier, inst, left)
          : nothing
      }
    `;
  }

  /** The red vignette of an unstable nation, riot flashes and the collapse. */
  private renderScreenFx(tier: DebtTier, inst: number) {
    const now = Date.now();
    const parts: TemplateResult[] = [];
    if (tier > 0) {
      const a = 0.1 + (inst / 100) * 0.45;
      const size = 60 + inst * 1.6;
      const speed = tier >= 4 ? 0.7 : tier >= 3 ? 1.1 : tier >= 2 ? 1.8 : 3;
      const color = tier >= 2 ? "220,38,38" : "245,158,11";
      parts.push(
        html`<div
          class="fo-debt-vignette pointer-events-none fixed inset-0 z-[55]"
          style="box-shadow: inset 0 0 ${size}px ${size / 3}px rgba(${color},${a.toFixed(
            2,
          )}); animation-duration:${speed}s"
        ></div>`,
      );
    }
    if (now - this.riotAt < RIOT_FLASH_MS) {
      parts.push(
        html`<div
          class="fo-debt-flash pointer-events-none fixed inset-0 z-[56]"
        ></div>`,
      );
    }
    if (now - this.collapseAt < COLLAPSE_MS) {
      parts.push(
        html`<div
          class="fo-debt-collapse pointer-events-none fixed inset-0 z-[9100] flex flex-col items-center justify-center"
        >
          <div
            class="fo-debt-banner rounded-xl border-2 border-rose-500 bg-black/80 px-8 py-4 text-center shadow-[0_0_60px_rgba(225,29,72,0.8)]"
          >
            <div
              class="text-4xl font-black uppercase tracking-widest text-rose-500 sm:text-6xl"
            >
              ${t("collapse_banner")}
            </div>
            <div class="mt-2 text-sm font-bold text-amber-300 sm:text-lg">
              ${t("collapse_sub", { land: this.collapseLand })}
            </div>
          </div>
        </div>`,
      );
    }
    return parts;
  }

  private renderButton(
    limit: bigint,
    tier: DebtTier,
    inst: number,
    left: number,
    urgent: boolean,
  ) {
    const look = TIER_LOOK[tier];
    const used = Math.min(1, this.mine.debt / Math.max(1, Number(limit)));
    const tone = this.mine.defaulted
      ? "border-red-500/70 text-red-200"
      : this.mine.debt > 0
        ? `${look.border} ${look.text}`
        : "border-amber-400/30 text-amber-100";
    const alarm = !this.mine.defaulted && (urgent || tier >= 3);
    return html`<button
      class="fixed left-2 lg:left-3 top-[52%] z-[60] flex items-center gap-1.5 rounded-lg border bg-slate-900/85 px-2.5 py-1.5 text-xs font-bold shadow hover:bg-slate-800 ${tone} ${
        alarm ? "fo-debt-alarm" : ""
      }"
      title=${t("title")}
      @click=${() => this.toggle()}
    >
      🏦 ${t("button")}
      ${
        this.mine.debt > 0
          ? html`<span
              class="relative inline-block h-1.5 w-10 overflow-hidden rounded bg-white/15"
            >
              <span
                class="absolute inset-y-0 left-0 ${look.bar}"
                style="width:${Math.round(used * 100)}%"
              ></span>
              <span class="absolute inset-y-0 left-1/2 w-px bg-white/80"></span>
            </span>`
          : nothing
      }
      ${
        tier > 0
          ? html`<span class="font-mono">${look.icon}${inst}%</span>`
          : nothing
      }
      ${
        this.mine.defaulted
          ? html`<span class="font-mono text-red-300">✖</span>`
          : nothing
      }
      ${
        left >= 0 && this.mine.nextNeed > 0
          ? html`<span class="font-mono ${urgent ? "text-red-300" : ""}"
              >⏳${clock(left)}</span
            >`
          : nothing
      }
    </button>`;
  }

  private renderPanel(
    gold: bigint,
    limitBig: bigint,
    tier: DebtTier,
    inst: number,
    left: number,
  ) {
    const debtBig = BigInt(Math.max(0, Math.round(this.mine.debt)));
    const limit = Number(limitBig);
    const debt = this.mine.debt;
    const myGold = Number(gold);
    const look = TIER_LOOK[tier];

    // The loan being considered on the slider, and where it would leave you.
    const canBig = this.mine.defaulted
      ? 0n
      : maxPrincipalToCap(debtBig, limitBig, limitBig);
    const safeBig = this.mine.defaulted
      ? 0n
      : maxSafePrincipal(debtBig, limitBig);
    const can = Number(canBig);
    const amount = Math.floor((can * this.pick) / 1000);
    const amountBig = BigInt(amount);
    const owe = Number(owedFor(amountBig, debtBig, limitBig));
    const rate = Number(loanInterestPercent(debtBig, amountBig, limitBig));
    const after = debt + owe;
    const afterInst = debtInstability(BigInt(after), limitBig);
    const afterTier = debtTier(afterInst);
    const afterLook = TIER_LOOK[afterTier];
    const safeMark = can > 0 ? (Number(safeBig) / can) * 100 : 0;

    const safeCap = Math.floor((limit * DEBT_SAFE_THRESHOLD_PERCENT) / 100);
    const toSafe = Math.max(0, Math.ceil(debt - safeCap));
    const confirming = Date.now() < this.confirmUntil;

    const close = () => (this.open = false);
    return html`<div
      class="fixed inset-0 z-[9000] flex items-center justify-center bg-black/60 p-3"
      @click=${(e: Event) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        class="flex max-h-[92dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-xl border bg-slate-900/95 p-4 text-white shadow-2xl ${
          tier >= 3
            ? "border-red-500/70 fo-debt-panel-alarm"
            : "border-white/15"
        }"
      >
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-lg font-bold">🏦 ${t("title")}</h3>
          <span class="ml-auto font-mono text-sm text-amber-300"
            >💰 ${renderNumber(myGold)}</span
          >
          <button
            class="h-7 w-7 rounded-full bg-white/10 hover:bg-white/20"
            @click=${close}
          >
            ✕
          </button>
        </div>

        ${this.renderStatus(tier, inst, look)}
        ${this.renderGauge(
          debt,
          limit,
          after,
          amount > 0,
          look.bar,
          afterLook.bar,
        )}
        ${this.renderEffects(tier, inst)}
        ${this.renderDeadline(left, inst, myGold)}
        ${
          this.mine.defaulted
            ? nothing
            : html`<section
                class="rounded-lg border border-white/10 bg-black/25 p-3"
              >
                <div class="mb-2 flex items-baseline justify-between">
                  <span class="text-xs font-bold uppercase text-amber-200"
                    >${t("borrow")}</span
                  >
                  <span class="text-[11px] text-white/55"
                    >${t("max", { amount: renderNumber(can) })}</span
                  >
                </div>
                ${
                  can <= 0
                    ? html`<p class="text-xs text-white/60">
                        ${t("no_credit")}
                      </p>`
                    : html`
                        <div class="relative">
                          <input
                            type="range"
                            min="0"
                            max="1000"
                            step="5"
                            .value=${String(this.pick)}
                            class="fo-debt-range w-full"
                            @input=${(e: Event) => {
                              this.pick = Number(
                                (e.target as HTMLInputElement).value,
                              );
                              this.confirmUntil = 0;
                            }}
                          />
                          ${
                            safeMark > 0 && safeMark < 100
                              ? html`<div
                                  class="pointer-events-none absolute -bottom-3 text-[9px] text-emerald-300"
                                  style="left:calc(${safeMark}% - 14px)"
                                >
                                  ▲ ${t("safe_mark")}
                                </div>`
                              : nothing
                          }
                        </div>
                        <div class="mt-4 grid grid-cols-3 gap-1 text-center">
                          ${stat(t("you_get"), `+${renderNumber(amount)}`, "text-amber-300")}
                          ${stat(
                            t("you_owe"),
                            renderNumber(owe),
                            rate > 10 ? "text-orange-300" : "text-white",
                            `${rate}%`,
                          )}
                          ${stat(
                            t("after"),
                            `${afterLook.icon} ${t(`tier_${afterTier}`)}`,
                            afterLook.text,
                            afterTier > 0 ? `${afterInst}%` : undefined,
                          )}
                        </div>
                        <button
                          class="mt-2 w-full rounded-md border px-3 py-2 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${afterLook.border} ${afterLook.bg} hover:brightness-125 ${
                            confirming ? "fo-debt-alarm" : ""
                          }"
                          ?disabled=${amount <= 0}
                          @click=${() => {
                            if (afterTier >= 2 && !confirming) {
                              this.confirmUntil = Date.now() + CONFIRM_MS;
                              return;
                            }
                            this.confirmUntil = 0;
                            this.send("borrow", amount);
                            this.pick = 0;
                          }}
                        >
                          ${
                            confirming
                              ? t("confirm", {
                                  tier: t(`tier_${afterTier}`),
                                })
                              : t("borrow_btn", {
                                  amount: renderNumber(amount),
                                })
                          }
                        </button>
                      `
                }
              </section>`
        }
        ${
          debt > 0
            ? html`<section class="grid grid-cols-2 gap-2">
                ${
                  toSafe > 0 && !this.mine.defaulted
                    ? repayBtn(`🛡️ ${t("repay_safe")}`, toSafe, myGold, () =>
                        this.send("repay", toSafe),
                      )
                    : repayBtn(
                        `½ ${t("repay_half")}`,
                        Math.ceil(debt / 2),
                        myGold,
                        () => this.send("repay", Math.ceil(debt / 2)),
                      )
                }
                ${repayBtn(`✔ ${t("repay_all")}`, debt, myGold, () =>
                  this.send("repay", debt),
                )}
              </section>`
            : nothing
        }

        <details class="text-[11px] leading-snug text-white/60">
          <summary class="cursor-pointer select-none text-white/75">
            ${t("how")}
          </summary>
          <p class="mt-1">
            ${t("rules", { minutes: this.repayTicks() / 600 })}
          </p>
        </details>
      </div>
    </div>`;
  }

  private renderStatus(
    tier: DebtTier,
    inst: number,
    look: (typeof TIER_LOOK)[DebtTier],
  ) {
    if (this.mine.defaulted) {
      return html`<div
        class="rounded-lg border-2 border-red-600 bg-red-950/60 p-3 text-red-100"
      >
        <div class="text-base font-black uppercase">
          ✖ ${t("defaulted_title")}
        </div>
        <p class="mt-1 text-xs">${t("defaulted_body")}</p>
      </div>`;
    }
    return html`<div
      class="flex items-center gap-3 rounded-lg border-2 p-3 ${look.border} ${look.bg} ${
        tier >= 4 ? "fo-debt-alarm" : ""
      }"
    >
      <div class="text-3xl leading-none">${look.icon}</div>
      <div class="min-w-0 flex-1">
        <div class="flex items-baseline justify-between gap-2">
          <span class="text-base font-black uppercase ${look.text}"
            >${t(`tier_${tier}`)}</span
          >
          ${
            tier > 0
              ? html`<span class="font-mono text-sm font-bold ${look.text}"
                  >${inst}%</span
                >`
              : nothing
          }
        </div>
        <p class="text-[11px] text-white/75">${t(`tier_desc_${tier}`)}</p>
      </div>
    </div>`;
  }

  /** Debt against the limit, over the five coloured zones. */
  private renderGauge(
    debt: number,
    limit: number,
    after: number,
    preview: boolean,
    nowBar: string,
    previewBar: string,
  ) {
    const pct = (v: number) =>
      Math.max(0, Math.min(100, (v / Math.max(1, limit)) * 100));
    return html`<div>
      <div class="flex justify-between text-xs text-white/70">
        <span>${t("owed")}</span>
        <span class="font-mono"
          >${renderNumber(debt)} / ${renderNumber(limit)}</span
        >
      </div>
      <div class="relative mt-1 h-4 overflow-hidden rounded-md bg-black/40">
        ${ZONES.map(
          (z) =>
            html`<div
              class="absolute inset-y-0 opacity-60 ${z.cls}"
              style="left:${z.from * 100}%;width:${(z.to - z.from) * 100}%"
            ></div>`,
        )}
        ${
          preview
            ? html`<div
                class="fo-debt-stripes absolute inset-y-0 opacity-70 ${previewBar}"
                style="left:${pct(debt)}%;width:${pct(after) - pct(debt)}%"
              ></div>`
            : nothing
        }
        <div
          class="absolute inset-y-0 left-0 border-r-2 border-white shadow-[0_0_8px_rgba(255,255,255,0.4)] ${nowBar}"
          style="width:${pct(debt)}%"
        ></div>
      </div>
      <div class="relative mt-0.5 h-3 text-[9px] text-white/55">
        <span class="absolute left-0">0</span>
        <span class="absolute -translate-x-1/2" style="left:50%">50%</span>
        <span class="absolute -translate-x-1/2" style="left:75%">75%</span>
        <span class="absolute right-0">100%</span>
      </div>
    </div>`;
  }

  /** What hurts now (lit) and what comes if the debt grows (dimmed). */
  private renderEffects(tier: DebtTier, inst: number) {
    if (this.mine.defaulted || this.mine.debt <= 0) return nothing;
    const probe = Math.max(1, inst);
    const flight = debtGoldFlightPercent(
      Math.max(inst, DEBT_FLIGHT_INSTABILITY),
    );
    const chips: { on: boolean; text: string }[] = [
      {
        on: tier >= 1,
        text: `💸 ${t("fx_income", { n: 100 - debtIncomePercent(probe) })}`,
      },
      {
        on: tier >= 1,
        text: `🏃 ${t("fx_desert", {
          n: ((probe * DESERTION_PER_10K_PER_INSTABILITY) / 100).toFixed(1),
        })}`,
      },
      {
        on: inst >= DEBT_RIOT_INSTABILITY,
        text: `🔥 ${t("fx_riots")}`,
      },
      {
        on: inst >= DEBT_WRECK_INSTABILITY,
        text: `🏚️ ${t("fx_wreck")}`,
      },
      {
        on: inst >= DEBT_FLIGHT_INSTABILITY,
        text: `💨 ${t("fx_flight", { n: flight })}`,
      },
    ];
    return html`<div class="flex flex-wrap gap-1">
      ${chips.map(
        (c) =>
          html`<span
            class="rounded px-1.5 py-0.5 text-[11px] ${
              c.on
                ? "bg-red-600/35 font-bold text-red-100 ring-1 ring-red-400/60"
                : "bg-white/5 text-white/35"
            }"
            >${c.text}</span
          >`,
      )}
    </div>`;
  }

  private renderDeadline(left: number, inst: number, myGold: number) {
    if (left < 0 || this.mine.defaulted) return nothing;
    const need = this.mine.nextNeed;
    const frac = Math.max(0, Math.min(1, (left * 10) / this.repayTicks()));
    const cat = catastropheProfile(inst);
    const urgent = need > 0 && left * 10 <= URGENT_TICKS;
    return html`<section
      class="rounded-lg border p-3 ${
        need > 0
          ? urgent
            ? "fo-debt-alarm border-red-500 bg-red-900/40"
            : "border-amber-400/50 bg-amber-500/10"
          : "border-emerald-400/50 bg-emerald-500/10"
      }"
    >
      <div class="flex items-center justify-between text-xs">
        <span>${t("next_deadline")}</span>
        <span class="font-mono text-base font-bold">⏳ ${clock(left)}</span>
      </div>
      <div class="mt-1 h-1.5 overflow-hidden rounded bg-white/10">
        <div
          class="h-full ${need > 0 ? (urgent ? "bg-red-500" : "bg-amber-400") : "bg-emerald-400"}"
          style="width:${Math.round(frac * 100)}%"
        ></div>
      </div>
      ${
        need > 0
          ? html`
              <p
                class="mt-2 text-[11px] ${
                  cat.catastrophic ? "font-bold text-red-300" : "text-white/70"
                }"
              >
                ${
                  cat.catastrophic
                    ? t("if_default", {
                        land: cat.tileLossPercent,
                        troops: cat.troopLossPercent,
                        buildings: cat.structureLossPercent,
                      })
                    : t("if_default_safe")
                }
              </p>
              <button
                class="mt-2 w-full rounded-md border border-emerald-400/60 bg-emerald-500/25 px-3 py-1.5 text-sm font-bold hover:bg-emerald-500/40 disabled:cursor-not-allowed disabled:opacity-35"
                ?disabled=${myGold <= 0}
                @click=${() => this.send("repay", need)}
              >
                ${t("pay_due", { amount: renderNumber(need) })}
                ${
                  myGold < need
                    ? html`<span
                        class="block text-[10px] font-normal text-red-200"
                        >${t("not_enough", {
                          amount: renderNumber(need - myGold),
                        })}</span
                      >`
                    : nothing
                }
              </button>
            `
          : html`<p class="mt-1 text-[11px] text-emerald-200">
              ✓ ${t("deadline_met")}
            </p>`
      }
    </section>`;
  }
}

function stat(label: string, value: string, cls: string, sub?: string) {
  return html`<div class="rounded bg-white/5 px-1 py-1">
    <div class="text-[10px] uppercase text-white/50">${label}</div>
    <div class="font-mono text-xs font-bold leading-tight ${cls}">${value}</div>
    ${sub ? html`<div class="text-[10px] text-white/60">${sub}</div>` : nothing}
  </div>`;
}

function repayBtn(
  label: string,
  amount: number,
  gold: number,
  onClick: () => void,
) {
  return html`<button
    class="flex flex-col items-center rounded-md border border-emerald-400/50 bg-emerald-500/15 px-2 py-1.5 text-xs font-bold hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-35"
    ?disabled=${amount <= 0 || gold <= 0}
    @click=${onClick}
  >
    <span>${label}</span>
    <span class="font-mono text-[10px] font-normal opacity-80"
      >${renderNumber(Math.min(amount, gold))}${
        gold < amount ? ` / ${renderNumber(amount)}` : ""
      }</span
    >
  </button>`;
}

function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

const STYLE = html`<style>
  .fo-debt-vignette {
    animation: fo-debt-breathe ease-in-out infinite;
  }
  @keyframes fo-debt-breathe {
    0%,
    100% {
      opacity: 0.55;
    }
    50% {
      opacity: 1;
    }
  }
  .fo-debt-flash {
    animation: fo-debt-flash 1.1s ease-out forwards;
    box-shadow: inset 0 0 220px 90px rgba(239, 68, 68, 0.75);
  }
  @keyframes fo-debt-flash {
    0% {
      opacity: 0;
    }
    12% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
  .fo-debt-collapse {
    animation: fo-debt-collapse 5.5s ease-out forwards;
    background: radial-gradient(
      circle,
      rgba(127, 29, 29, 0.25) 0%,
      rgba(69, 10, 10, 0.75) 100%
    );
  }
  @keyframes fo-debt-collapse {
    0% {
      opacity: 0;
      background-color: rgba(255, 255, 255, 0.6);
    }
    4% {
      opacity: 1;
      background-color: rgba(239, 68, 68, 0.45);
    }
    80% {
      opacity: 1;
      background-color: transparent;
    }
    100% {
      opacity: 0;
    }
  }
  .fo-debt-banner {
    animation: fo-debt-banner 5.5s cubic-bezier(0.2, 1.6, 0.4, 1) forwards;
  }
  @keyframes fo-debt-banner {
    0% {
      transform: scale(2.4) rotate(-4deg);
      opacity: 0;
    }
    8% {
      transform: scale(1) rotate(-2deg);
      opacity: 1;
    }
    10%,
    14% {
      transform: translateX(-8px) rotate(-2deg);
    }
    12%,
    16% {
      transform: translateX(8px) rotate(-2deg);
    }
    18%,
    85% {
      transform: translateX(0) rotate(-2deg);
      opacity: 1;
    }
    100% {
      transform: translateY(40px) rotate(-2deg);
      opacity: 0;
    }
  }
  .fo-debt-alarm {
    animation: fo-debt-alarm 0.9s ease-in-out infinite;
  }
  @keyframes fo-debt-alarm {
    0%,
    100% {
      box-shadow: 0 0 0 0 rgba(239, 68, 68, 0);
    }
    50% {
      box-shadow: 0 0 14px 3px rgba(239, 68, 68, 0.75);
    }
  }
  .fo-debt-panel-alarm {
    animation: fo-debt-alarm 1.4s ease-in-out infinite;
  }
  .fo-debt-stripes {
    background-image: repeating-linear-gradient(
      45deg,
      rgba(255, 255, 255, 0.35) 0 4px,
      transparent 4px 8px
    );
  }
  .fo-debt-range {
    accent-color: #f59e0b;
  }
  /* The game's Reduce motion setting (class on <html>), not the system's. */
  .reduce-motion .fo-debt-vignette,
  .reduce-motion .fo-debt-alarm,
  .reduce-motion .fo-debt-panel-alarm,
  .reduce-motion .fo-debt-banner {
    animation: none;
  }
</style>`;
