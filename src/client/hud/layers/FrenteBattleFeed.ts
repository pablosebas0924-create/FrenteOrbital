import { UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  FrenteEventUpdate,
  GameUpdateType,
} from "@openfront/engine-api/game/GameUpdates";
import { assetUrl } from "@openfront/shared/AssetUrls";
import { html, LitElement, nothing, type TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import { Controller } from "../../Controller";
import { frenteFx, ShieldPulseKind } from "../../render/FrenteFx";
import { translateText } from "../../Utils";
import { GameView, PlayerView } from "../../view";

/** How long a line stays on screen before fading (ms). */
const SHOW_MS = 9000;
/** Lines kept on screen at once. */
const MAX_VISIBLE = 5;
/** Lines kept in the history. */
const MAX_HISTORY = 300;

interface FeedLine {
  id: number;
  at: number;
  /** Game time, "mm:ss". */
  clock: string;
  icon: string;
  tone: "red" | "orange" | "cyan" | "green" | "grey" | "violet";
  body: TemplateResult;
}

const TONES: Record<FeedLine["tone"], string> = {
  red: "border-red-500/70",
  orange: "border-orange-400/70",
  cyan: "border-cyan-400/70",
  green: "border-emerald-400/70",
  grey: "border-white/30",
  violet: "border-violet-400/70",
};

/**
 * Frente Orbital — battle feed. Everything big that happens (nukes and
 * railgun shots, pulse shields at work, sunk carriers, alliances, betrayals,
 * eliminations, storms and economic crises) appears at the side of the screen
 * with each nation's flag, fades out on its own, and the whole history can be
 * opened at any time. It also hands storms and shield flashes to the
 * renderer (see FrenteFx).
 */
@customElement("frente-battle-feed")
export class FrenteBattleFeed extends LitElement implements Controller {
  public game: GameView;

  @state() private lines: FeedLine[] = [];
  @state() private historyOpen = false;
  @state() private now = Date.now();
  private nextId = 1;
  private timer: number | null = null;

  createRenderRoot() {
    return this;
  }

  init() {
    frenteFx.reset();
    this.lines = [];
    this.timer = window.setInterval(() => {
      this.now = Date.now();
    }, 1000);
    return () => {
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
    };
  }

  tick() {
    const updates = this.game?.updatesSinceLastTick();
    if (!updates) return;
    const weather = updates[GameUpdateType.FrenteWeather];
    if (weather !== undefined && weather.length > 0) {
      const w = weather[weather.length - 1];
      frenteFx.storms = w.storms.map((s) => ({ ...s }));
    }
    for (const e of updates[GameUpdateType.FrenteEvent] ?? []) {
      this.onEvent(e);
    }
  }

  private player(id: number | null): PlayerView | null {
    if (id === null) return null;
    const p = this.game.playerBySmallID(id);
    return p.isPlayer() ? (p as PlayerView) : null;
  }

  private nation(p: PlayerView | null): TemplateResult {
    if (p === null) return html`<span class="text-white/60">?</span>`;
    const flag = p.cosmetics?.flag;
    return html`<span class="inline-flex items-center gap-1 align-middle"
      >${
        flag
          ? html`<img
              src=${assetUrl(flag)}
              alt=""
              class="h-3.5 w-5 rounded-[2px] object-cover ring-1 ring-black/40"
            />`
          : nothing
      }<b class="text-white">${p.displayName()}</b></span
    >`;
  }

  private clock(): string {
    const secs = Math.floor(this.game.ticksSinceStart() / 10);
    return `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(
      secs % 60,
    ).padStart(2, "0")}`;
  }

  private onEvent(e: FrenteEventUpdate) {
    const a = this.player(e.player);
    const b = this.player(e.other);
    const A = this.nation(a);
    const B = this.nation(b);
    const t = (key: string) => translateText(`frente.feed.${key}`);
    let line: Omit<FeedLine, "id" | "at" | "clock"> | null = null;
    switch (e.kind) {
      case "nuke_launch": {
        const what =
          e.label === UnitType.MIRV
            ? t("mirv")
            : e.label === UnitType.HydrogenBomb
              ? t("hbomb")
              : t("abomb");
        line = {
          icon: "☢️",
          tone: "red",
          body: b
            ? html`${A} ${t("launched")} ${what} ${t("against")} ${B}`
            : html`${A} ${t("launched")} ${what}`,
        };
        break;
      }
      case "railgun_fire":
        line = {
          icon: "⚡",
          tone: "cyan",
          body: b
            ? html`${A} ${t("railgun_at")} ${B}`
            : html`${A} ${t("railgun")}`,
        };
        break;
      case "shield_deflect":
      case "shield_stop":
      case "shield_fail": {
        const kind = e.kind.slice("shield_".length) as ShieldPulseKind;
        this.pulse(e, kind);
        line = {
          icon: kind === "fail" ? "💥" : "🛡️",
          tone: kind === "fail" ? "orange" : "cyan",
          body: html`${t(`shield_${kind}`)} ${A} · ${B}`,
        };
        break;
      }
      case "carrier_sunk":
        line = {
          icon: "🚢",
          tone: "orange",
          body: b
            ? html`${B} ${t("sank_carrier_of")} ${A}`
            : html`${t("carrier_lost")} ${A}`,
        };
        break;
      case "alliance":
        line = {
          icon: "🤝",
          tone: "green",
          body: html`${A} ${t("allied_with")} ${B}`,
        };
        break;
      case "betrayal":
        line = {
          icon: "🗡️",
          tone: "red",
          body: html`${A} ${t("betrayed")} ${B}`,
        };
        break;
      case "eliminated":
        line = {
          icon: "☠️",
          tone: "grey",
          body: html`${A} ${t("eliminated")}`,
        };
        break;
      case "storm_start":
        line = { icon: "🌀", tone: "violet", body: html`${t("storm_start")}` };
        break;
      case "storm_end":
        line = { icon: "🌤️", tone: "grey", body: html`${t("storm_end")}` };
        break;
      case "crisis_start":
        line = {
          icon: "📉",
          tone: "orange",
          body: html`${t("crisis_start")} ${A}
            <span class="text-orange-300">(−${e.label ?? "50"}% 💰)</span>`,
        };
        break;
      case "crisis_end":
        line = {
          icon: "📈",
          tone: "green",
          body: html`${A} ${t("crisis_end")}`,
        };
        break;
    }
    if (line === null) return;
    this.lines = [
      ...this.lines,
      { ...line, id: this.nextId++, at: Date.now(), clock: this.clock() },
    ].slice(-MAX_HISTORY);
    this.now = Date.now();
  }

  private pulse(e: FrenteEventUpdate, kind: ShieldPulseKind) {
    if (e.tile === null) return;
    const g = this.game;
    const level =
      g
        .units(UnitType.PulseShield)
        .find((u) => u.tile() === e.tile)
        ?.level() ?? 1;
    frenteFx.pulses.push({
      x: g.x(e.tile) + 0.5,
      y: g.y(e.tile) + 0.5,
      radius: g.config().pulseShieldRange(level),
      kind,
      at: performance.now(),
    });
  }

  render() {
    if (!this.game) return nothing;
    const recent = this.lines
      .filter((l) => this.now - l.at < SHOW_MS)
      .slice(-MAX_VISIBLE);
    return html`
      <div
        class="pointer-events-none fixed right-2 top-[30%] z-[60] flex w-[min(20rem,80vw)] flex-col items-end gap-1"
      >
        <button
          class="pointer-events-auto mb-1 rounded-md bg-black/60 px-2 py-0.5 text-xs font-semibold text-white/80 hover:bg-black/80"
          title=${translateText("frente.feed.history")}
          @click=${() => (this.historyOpen = !this.historyOpen)}
        >
          📜 ${translateText("frente.feed.history")} (${this.lines.length})
        </button>
        ${recent.map((l) => {
          const age = this.now - l.at;
          const fading = age > SHOW_MS - 2000;
          return html`<div
            class="w-full rounded-md border-l-4 ${
              TONES[l.tone]
            } bg-black/65 px-2 py-1 text-xs leading-snug text-white/85 shadow transition-opacity duration-[2000ms] ${
              fading ? "opacity-0" : "opacity-100"
            }"
          >
            <span class="mr-1">${l.icon}</span>${l.body}
          </div>`;
        })}
      </div>
      ${this.historyOpen ? this.renderHistory() : nothing}
    `;
  }

  private renderHistory() {
    return html`<div
      class="fixed inset-0 z-[9000] flex items-center justify-center bg-black/50 p-3"
      @click=${(e: Event) => {
        if (e.target === e.currentTarget) this.historyOpen = false;
      }}
    >
      <div
        class="flex max-h-[80vh] w-full max-w-lg flex-col rounded-xl border border-white/15 bg-slate-900/95 text-white shadow-2xl"
      >
        <div
          class="flex items-center justify-between border-b border-white/10 px-4 py-2"
        >
          <h3 class="font-bold">📜 ${translateText("frente.feed.history")}</h3>
          <button
            class="h-7 w-7 rounded-full bg-white/10 hover:bg-white/20"
            @click=${() => (this.historyOpen = false)}
          >
            ✕
          </button>
        </div>
        <div class="flex-1 overflow-y-auto px-3 py-2 text-sm">
          ${
            this.lines.length === 0
              ? html`<p class="py-6 text-center text-white/50">
                  ${translateText("frente.feed.empty")}
                </p>`
              : [...this.lines]
                  .reverse()
                  .map(
                    (l) =>
                      html`<div
                        class="mb-1 rounded border-l-4 ${
                          TONES[l.tone]
                        } bg-white/5 px-2 py-1"
                      >
                        <span class="mr-2 font-mono text-xs text-white/40"
                          >${l.clock}</span
                        ><span class="mr-1">${l.icon}</span>${l.body}
                      </div>`,
                  )
          }
        </div>
      </div>
    </div>`;
  }
}
