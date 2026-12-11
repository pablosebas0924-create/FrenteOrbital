import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { GameUpdateType } from "@openfront/engine-api/game/GameUpdates";
import {
  TECH_BRANCHES,
  TECH_TREE,
  TechBranch,
} from "@openfront/engine-lib/configuration/TechTree";
import { renderNumber } from "@openfront/engine-lib/Format";
import { assetUrl } from "@openfront/shared/AssetUrls";
import { EventBus } from "@openfront/shared/EventBus";
import { html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { Controller } from "../../Controller";
import { SendResearchIntentEvent } from "../../Transport";
import { translateText } from "../../Utils";
import { GameView } from "../../view";

/** Icons of what each level unlocks. */
const UNIT_ICONS: Partial<Record<UnitType, string>> = {
  [UnitType.Warship]: "images/BattleshipIconWhite.svg",
  [UnitType.Submarine]: "images/SubmarineIconWhite.svg",
  [UnitType.AircraftCarrier]: "images/AircraftCarrierIconWhite.svg",
  [UnitType.Airport]: "images/AirportIconWhite.svg",
  [UnitType.MilitaryBase]: "images/MilitaryBaseIconWhite.svg",
  [UnitType.Fighter]: "images/FighterIconWhite.svg",
  [UnitType.MissileSilo]: "images/MissileSiloIconWhite.svg",
  [UnitType.AtomBomb]: "images/NukeIconWhite.svg",
  [UnitType.HydrogenBomb]: "images/MushroomCloudIconWhite.svg",
  [UnitType.MIRV]: "images/MIRVIcon.svg",
  [UnitType.PulseShield]: "images/PulseShieldIconWhite.svg",
  [UnitType.Railgun]: "images/RailgunIconWhite.svg",
  [UnitType.RailgunShot]: "images/RailgunAmmoIconWhite.svg",
};

const BRANCH_ICON: Record<TechBranch, string> = {
  naval: "⚓",
  air: "✈️",
  nuclear: "☢️",
  energy: "⚡",
  civil: "🏗️",
};

const BRANCH_COLOR: Record<TechBranch, string> = {
  naval: "from-sky-600/40",
  air: "from-indigo-500/40",
  nuclear: "from-amber-600/40",
  energy: "from-cyan-500/40",
  civil: "from-emerald-600/40",
};

interface MyTech {
  levels: number[];
  branch: string | null;
  startTick: number;
  endTick: number;
}

/**
 * Frente Orbital — the technology tree screen. Five branches (naval, air,
 * nuclear, energy, civil defence); each level shows what it unlocks, its cost and research
 * time. One research at a time; it costs gold up front. Only shown in games
 * with the tech tree on.
 */
@customElement("frente-tech-tree")
export class FrenteTechTree extends LitElement implements Controller {
  public game: GameView;
  public eventBus: EventBus;

  @state() private open = false;
  @state() private mine: MyTech = {
    levels: TECH_BRANCHES.map(() => 0),
    branch: null,
    startTick: 0,
    endTick: 0,
  };
  @state() private tickNow = 0;
  /** A research was just requested and not confirmed yet. */
  @state() private pending: TechBranch | null = null;

  createRenderRoot() {
    return this;
  }

  init() {
    this.open = false;
  }

  private enabled(): boolean {
    return this.game?.config().gameConfig().techTree === true;
  }

  tick() {
    if (!this.game || !this.enabled()) return;
    const me = this.game.myPlayer();
    const updates = this.game.updatesSinceLastTick();
    for (const u of updates?.[GameUpdateType.FrenteTech] ?? []) {
      const row = u.players.find((p) => p.player === me?.smallID());
      if (row !== undefined) {
        this.mine = { ...row };
        if (row.branch !== null || this.pending !== null) this.pending = null;
      }
    }
    this.tickNow = this.game.ticks();
  }

  private research(branch: TechBranch) {
    this.pending = branch;
    this.eventBus.emit(new SendResearchIntentEvent(branch));
  }

  render() {
    if (!this.game || !this.enabled() || this.game.inSpawnPhase()) {
      return nothing;
    }
    const me = this.game.myPlayer();
    if (me === null) return nothing;
    const researching = this.mine.branch as TechBranch | null;
    const progress =
      researching === null
        ? 0
        : Math.min(
            1,
            (this.tickNow - this.mine.startTick) /
              Math.max(1, this.mine.endTick - this.mine.startTick),
          );
    return html`
      <button
        class="fixed left-2 top-[45%] z-[60] flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-slate-900/80 px-2 py-1 text-xs font-bold text-cyan-100 shadow hover:bg-slate-800"
        title=${translateText("frente.tech.title")}
        @click=${() => (this.open = !this.open)}
      >
        🔬 ${translateText("frente.tech.button")}
        ${
          researching !== null
            ? html`<span
                class="ml-1 inline-block h-1.5 w-10 overflow-hidden rounded bg-white/15"
                ><span
                  class="block h-full bg-cyan-400"
                  style="width:${Math.round(progress * 100)}%"
                ></span
              ></span>`
            : nothing
        }
      </button>
      ${this.open ? this.renderTree(me.gold(), researching, progress) : nothing}
    `;
  }

  private renderTree(
    gold: bigint,
    researching: TechBranch | null,
    progress: number,
  ) {
    return html`<div
      class="fixed inset-0 z-[9000] flex items-center justify-center bg-black/55 p-3"
      @click=${(e: Event) => {
        if (e.target === e.currentTarget) this.open = false;
      }}
    >
      <div
        class="flex max-h-[90dvh] w-full max-w-6xl flex-col rounded-xl border border-white/15 bg-slate-900/95 text-white shadow-2xl"
      >
        <div
          class="flex items-center justify-between border-b border-white/10 px-4 py-2"
        >
          <h3 class="text-lg font-bold">
            🔬 ${translateText("frente.tech.title")}
          </h3>
          <span class="text-sm text-amber-300"
            >💰 ${renderNumber(Number(gold))}</span
          >
          <button
            class="h-7 w-7 rounded-full bg-white/10 hover:bg-white/20"
            @click=${() => (this.open = false)}
          >
            ✕
          </button>
        </div>
        <p class="px-4 pt-2 text-xs text-white/60">
          ${translateText("frente.tech.hint")}
        </p>
        <div
          class="grid flex-1 grid-cols-1 gap-3 overflow-y-auto p-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          ${TECH_BRANCHES.map((b, bi) =>
            this.renderBranch(b, bi, gold, researching, progress),
          )}
        </div>
      </div>
    </div>`;
  }

  private renderBranch(
    branch: TechBranch,
    index: number,
    gold: bigint,
    researching: TechBranch | null,
    progress: number,
  ) {
    const have = this.mine.levels[index] ?? 0;
    return html`<div
      class="flex flex-col gap-2 rounded-lg bg-gradient-to-b ${
        BRANCH_COLOR[branch]
      } to-transparent p-2"
    >
      <h4 class="text-center font-bold">
        ${BRANCH_ICON[branch]} ${translateText(`frente.tech.branch_${branch}`)}
      </h4>
      ${TECH_TREE[branch].map((level, i) => {
        const done = i < have;
        const next = i === have;
        const active = next && researching === branch;
        const affordable = gold >= level.cost;
        const canStart =
          next && researching === null && affordable && this.pending === null;
        const state = done
          ? "border-emerald-400/70 bg-emerald-900/30"
          : active
            ? "border-cyan-300 bg-cyan-900/30"
            : next
              ? "border-white/40 bg-white/5"
              : "border-white/10 bg-black/20 opacity-60";
        return html`<div class="rounded-md border ${state} p-2">
          <div class="flex items-center justify-between text-xs">
            <b>${translateText("frente.tech.level")} ${i + 1}</b>
            ${
              done
                ? html`<span class="text-emerald-300">✓</span>`
                : html`<span class="text-white/60"
                    >⏱ ${Math.round(level.ticks / 10)} s</span
                  >`
            }
          </div>
          <div class="mt-1 text-sm font-semibold">
            ${translateText(`frente.tech.${level.key}`)}
          </div>
          <div class="mt-1 flex flex-wrap gap-1">
            ${level.unlocks.map(
              (u) =>
                html`<span
                  class="inline-flex items-center gap-1 rounded bg-black/30 px-1 py-0.5 text-[11px]"
                  >${
                    UNIT_ICONS[u]
                      ? html`<img
                          src=${assetUrl(UNIT_ICONS[u]!)}
                          class="h-4 w-4"
                          alt=""
                        />`
                      : nothing
                  }${translateText(unitKey(u))}</span
                >`,
            )}
            ${
              level.upgrade
                ? html`<span class="rounded bg-black/30 px-1 py-0.5 text-[11px]"
                    >⬆️ ${translateText(`frente.tech.${level.upgrade}`)}</span
                  >`
                : nothing
            }
          </div>
          ${
            active
              ? html`<div class="mt-2 h-2 overflow-hidden rounded bg-white/15">
                  <div
                    class="h-full bg-cyan-400 transition-all"
                    style="width:${Math.round(progress * 100)}%"
                  ></div>
                </div>`
              : done
                ? nothing
                : html`<button
                    class="mt-2 w-full rounded px-2 py-1 text-xs font-bold ${
                      canStart
                        ? "bg-cyan-600 hover:bg-cyan-500"
                        : "cursor-not-allowed bg-white/10 text-white/40"
                    }"
                    ?disabled=${!canStart}
                    @click=${() => this.research(branch)}
                  >
                    ${translateText("frente.tech.research")} · 💰
                    ${renderNumber(Number(level.cost))}
                  </button>`
          }
        </div>`;
      })}
    </div>`;
  }
}

function unitKey(u: UnitType): string {
  return `unit_type.${u
    .toLowerCase()
    .replace(/ /g, "_")
    .replace("samlauncher", "sam_launcher")}`;
}
