import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  BuildableUnit,
  BuildMenus,
  bulkCost,
  Gold,
  PlayerBuildableUnitType,
  STRUCTURE_BULK_STEPS,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { renderNumber } from "@openfront/engine-lib/Format";
import { assetUrl } from "@openfront/shared/AssetUrls";
import { EventBus } from "@openfront/shared/EventBus";
import { css, html, LitElement } from "lit";
import { customElement, state } from "lit/decorators.js";
import { translateText } from "../../../client/Utils";
import { Controller } from "../../Controller";
import { guideEntry, guideText, researchNeeded } from "../../FrenteGuide";
import {
  CloseViewEvent,
  MouseDownEvent,
  ShowBuildMenuEvent,
  ShowEmojiMenuEvent,
} from "../../InputHandler";
import { TransformHandler } from "../../TransformHandler";
import {
  BuildUnitIntentEvent,
  SendUpgradeStructureIntentEvent,
} from "../../Transport";
import { UIState } from "../../UIState";
import { GameView } from "../../view";
import { pulseShieldPanel } from "../PulseShieldPanel";
const warshipIcon = assetUrl("images/BattleshipIconWhite.svg");
const cityIcon = assetUrl("images/CityIconWhite.svg");
const factoryIcon = assetUrl("images/FactoryIconWhite.svg");
const goldCoinIcon = assetUrl("images/GoldCoinIcon.svg");
const mirvIcon = assetUrl("images/MIRVIcon.svg");
const missileSiloIcon = assetUrl("images/MissileSiloIconWhite.svg");
const hydrogenBombIcon = assetUrl("images/MushroomCloudIconWhite.svg");
const atomBombIcon = assetUrl("images/NukeIconWhite.svg");
const portIcon = assetUrl("images/PortIcon.svg");
const samlauncherIcon = assetUrl("images/SamLauncherIconWhite.svg");
const shieldIcon = assetUrl("images/ShieldIconWhite.svg");
const airportIcon = assetUrl("images/AirportIconWhite.svg");
const pulseShieldIcon = assetUrl("images/PulseShieldIconWhite.svg");
const militaryBaseIcon = assetUrl("images/MilitaryBaseIconWhite.svg");
const fighterIcon = assetUrl("images/FighterIconWhite.svg");
const carrierIcon = assetUrl("images/AircraftCarrierIconWhite.svg");
const submarineIcon = assetUrl("images/SubmarineIconWhite.svg");
const railgunIcon = assetUrl("images/RailgunIconWhite.svg");
const railgunAmmoIcon = assetUrl("images/RailgunAmmoIconWhite.svg");

export interface BuildItemDisplay {
  unitType: PlayerBuildableUnitType;
  icon: string;
  description?: string;
  key?: string;
  countable?: boolean;
}

/**
 * Frente Orbital: ordered by accessibility — each row goes from what a
 * young nation can afford to what only a big one can, and the rows go
 * economy → defence → armed forces → strategic weapons.
 */
const buildTable: BuildItemDisplay[][] = [
  // Economy: what every nation can afford first.
  [
    {
      unitType: UnitType.City,
      icon: cityIcon,
      description: "build_menu.desc.city",
      key: "unit_type.city",
      countable: true,
    },
    {
      unitType: UnitType.Factory,
      icon: factoryIcon,
      description: "build_menu.desc.factory",
      key: "unit_type.factory",
      countable: true,
    },
    {
      unitType: UnitType.Port,
      icon: portIcon,
      description: "build_menu.desc.port",
      key: "unit_type.port",
      countable: true,
    },
    {
      unitType: UnitType.Airport,
      icon: airportIcon,
      description: "build_menu.desc.airport",
      key: "unit_type.airport",
      countable: true,
    },
  ],
  // Defence.
  [
    {
      unitType: UnitType.DefensePost,
      icon: shieldIcon,
      description: "build_menu.desc.defense_post",
      key: "unit_type.defense_post",
      countable: true,
    },
    {
      unitType: UnitType.SAMLauncher,
      icon: samlauncherIcon,
      description: "build_menu.desc.sam_launcher",
      key: "unit_type.sam_launcher",
      countable: true,
    },
    {
      unitType: UnitType.PulseShield,
      icon: pulseShieldIcon,
      description: "build_menu.desc.pulse_shield",
      key: "unit_type.pulse_shield",
      countable: true,
    },
  ],
  // Armed forces, from the cheapest ship to the aircraft carrier.
  [
    {
      unitType: UnitType.Warship,
      icon: warshipIcon,
      description: "build_menu.desc.warship",
      key: "unit_type.warship",
      countable: true,
    },
    {
      unitType: UnitType.MilitaryBase,
      icon: militaryBaseIcon,
      description: "build_menu.desc.military_base",
      key: "unit_type.military_base",
      countable: true,
    },
    {
      unitType: UnitType.Fighter,
      icon: fighterIcon,
      description: "build_menu.desc.fighter",
      key: "unit_type.fighter",
      countable: true,
    },
    {
      unitType: UnitType.Submarine,
      icon: submarineIcon,
      description: "build_menu.desc.submarine",
      key: "unit_type.submarine",
      countable: true,
    },
    {
      unitType: UnitType.AircraftCarrier,
      icon: carrierIcon,
      description: "build_menu.desc.aircraft_carrier",
      key: "unit_type.aircraft_carrier",
      countable: true,
    },
  ],
  // Strategic weapons, by price.
  [
    {
      unitType: UnitType.MissileSilo,
      icon: missileSiloIcon,
      description: "build_menu.desc.missile_silo",
      key: "unit_type.missile_silo",
      countable: true,
    },
    {
      unitType: UnitType.AtomBomb,
      icon: atomBombIcon,
      description: "build_menu.desc.atom_bomb",
      key: "unit_type.atom_bomb",
      countable: false,
    },
    {
      unitType: UnitType.HydrogenBomb,
      icon: hydrogenBombIcon,
      description: "build_menu.desc.hydrogen_bomb",
      key: "unit_type.hydrogen_bomb",
      countable: false,
    },
    {
      unitType: UnitType.MIRV,
      icon: mirvIcon,
      description: "build_menu.desc.mirv",
      key: "unit_type.mirv",
      countable: false,
    },
  ],
  // The railgun and its ammunition.
  [
    {
      unitType: UnitType.Railgun,
      icon: railgunIcon,
      description: "build_menu.desc.railgun",
      key: "unit_type.railgun",
      countable: true,
    },
    {
      unitType: UnitType.RailgunShot,
      icon: railgunAmmoIcon,
      description: "build_menu.desc.railgun_shot",
      key: "unit_type.railgun_shot",
      countable: false,
    },
  ],
];

export const flattenedBuildTable = buildTable.flat();

@customElement("build-menu")
export class BuildMenu extends LitElement implements Controller {
  public game: GameView;
  public eventBus: EventBus;
  public uiState: UIState;
  private clickedTile: TileRef;
  public playerBuildables: BuildableUnit[] | null = null;
  private filteredBuildTable: BuildItemDisplay[][] = buildTable;
  public transformHandler: TransformHandler;

  init() {
    this.eventBus.on(ShowBuildMenuEvent, (e) => {
      if (!this.game.myPlayer()?.isAlive()) {
        return;
      }
      if (!this._hidden) {
        // Players sometimes hold control while building a unit,
        // so if the menu is already open, ignore the event.
        return;
      }
      const clickedCell = this.transformHandler.screenToWorldCoordinates(
        e.x,
        e.y,
      );
      if (!this.game.isValidCoord(clickedCell.x, clickedCell.y)) {
        return;
      }
      const tile = this.game.ref(clickedCell.x, clickedCell.y);
      this.showMenu(tile);
    });
    this.eventBus.on(CloseViewEvent, () => this.hideMenu());
    this.eventBus.on(ShowEmojiMenuEvent, () => this.hideMenu());
    this.eventBus.on(MouseDownEvent, () => this.hideMenu());
  }

  tick() {
    if (!this._hidden) {
      void this.refresh();
    }
  }

  static styles = css`
    :host {
      display: block;
    }
    .build-menu {
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      z-index: 9999;
      background-color: #1e1e1e;
      padding: 15px;
      box-shadow: 0 0 20px rgba(0, 0, 0, 0.5);
      border-radius: 10px;
      display: flex;
      flex-direction: column;
      align-items: center;
      max-width: calc(95vw / var(--hud-zoom, 1));
      max-height: calc(95vh / var(--hud-zoom, 1));
      overflow-y: auto;
    }
    .build-description {
      font-size: 0.6rem;
    }
    .build-row {
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      width: 100%;
    }
    .build-button {
      position: relative;
      width: 120px;
      height: 140px;
      border: 2px solid #444;
      background-color: #2c2c2c;
      color: white;
      border-radius: 12px;
      cursor: pointer;
      transition:
        background-color 0.1s,
        border-color 0.1s,
        transform 0.1s;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      margin: 8px;
      padding: 10px;
      gap: 5px;
    }
    .build-button:not(:disabled):hover {
      background-color: #3a3a3a;
      transform: scale(1.05);
      border-color: #666;
    }
    .build-button:not(:disabled):active {
      background-color: #4a4a4a;
      transform: scale(0.95);
    }
    .build-button:disabled {
      background-color: #1a1a1a;
      border-color: #333;
      cursor: not-allowed;
      opacity: 0.7;
    }
    .build-button:disabled img {
      opacity: 0.5;
    }
    .build-button:disabled .build-cost {
      color: #ff4444;
    }
    .build-icon {
      font-size: 40px;
      margin-bottom: 5px;
    }
    .build-name {
      font-size: 14px;
      font-weight: bold;
      margin-bottom: 5px;
      text-align: center;
    }
    .build-cost {
      font-size: 14px;
    }
    .hidden {
      display: none !important;
    }
    .build-count-chip {
      position: absolute;
      top: -10px;
      right: -10px;
      background-color: #2c2c2c;
      color: white;
      padding: 2px 10px;
      border-radius: 10000px;
      transition:
        background-color 0.1s,
        border-color 0.1s;
      font-size: 12px;
      display: flex;
      justify-content: center;
      align-content: center;
      border: 1px solid #444;
    }
    .build-button:not(:disabled):hover > .build-count-chip {
      background-color: #3a3a3a;
      border-color: #666;
    }
    .build-button:not(:disabled):active > .build-count-chip {
      background-color: #4a4a4a;
    }
    .build-button:disabled > .build-count-chip {
      background-color: #1a1a1a;
      border-color: #333;
      cursor: not-allowed;
    }
    .build-count {
      font-weight: bold;
      font-size: 14px;
    }
    .build-multiplier-bar {
      order: -1;
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 6px;
    }
    .build-multiplier-btn {
      padding: 4px 12px;
      border-radius: 9999px;
      border: 1px solid #444;
      background: #2c2c2c;
      color: #ddd;
      font-size: 12px;
      font-weight: bold;
      cursor: pointer;
      transition:
        background-color 0.1s,
        border-color 0.1s;
    }
    .build-multiplier-btn:hover {
      background: #3a3a3a;
      border-color: #666;
    }
    .build-multiplier-btn.active {
      background: #d97706;
      border-color: #fbbf24;
      color: #fff;
    }
    .build-mult-badge {
      position: absolute;
      top: -10px;
      left: -10px;
      background-color: #d97706;
      color: #fff;
      padding: 2px 7px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: bold;
      border: 1px solid #fbbf24;
    }
    /* Frente Orbital: the unit card under the grid. */
    .unit-card {
      /* Stays in view at the bottom while the grid scrolls, and is never
         squeezed by the menu's max-height. */
      position: sticky;
      bottom: -15px;
      flex-shrink: 0;
      z-index: 1;
      box-shadow: 0 -6px 12px rgba(0, 0, 0, 0.5);
      width: 100%;
      max-width: 620px;
      min-height: 92px;
      margin-top: 8px;
      padding: 10px 12px;
      border: 1px solid #3a3a3a;
      border-radius: 10px;
      background: #262626;
      color: #ddd;
      font-size: 12px;
      line-height: 1.4;
      box-sizing: border-box;
    }
    .unit-card-head {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: bold;
      font-size: 14px;
      color: white;
      margin-bottom: 4px;
    }
    .unit-card-row {
      margin-top: 3px;
    }
    .unit-card-label {
      color: #9ad;
      font-weight: bold;
      margin-right: 4px;
    }
    .unit-card-lock {
      margin-top: 4px;
      color: #6ee7f9;
      font-weight: bold;
    }
    .unit-card-why {
      margin-top: 4px;
      color: #ff7a7a;
      font-weight: bold;
    }
    .unit-card-empty {
      color: #888;
      text-align: center;
      padding-top: 26px;
    }

    @media (max-width: 768px) {
      .build-menu {
        padding: 10px;
        max-height: calc(80vh / var(--hud-zoom, 1));
        width: calc(80vw / var(--hud-zoom, 1));
      }
      .build-button {
        width: 140px;
        height: 120px;
        margin: 4px;
        padding: 6px;
        gap: 5px;
      }
      .build-icon {
        font-size: 28px;
      }
      .build-name {
        font-size: 12px;
        margin-bottom: 3px;
      }
      .build-cost {
        font-size: 11px;
      }
      .build-count {
        font-weight: bold;
        font-size: 10px;
      }
      .build-count-chip {
        padding: 1px 5px;
      }
    }

    @media (max-width: 480px) {
      .build-menu {
        padding: 8px;
        max-height: calc(70vh / var(--hud-zoom, 1));
      }
      .build-button {
        width: calc(50% - 6px);
        height: 100px;
        margin: 3px;
        padding: 4px;
        border-width: 1px;
      }
      .build-icon {
        font-size: 24px;
      }
      .build-name {
        font-size: 10px;
        margin-bottom: 2px;
      }
      .build-cost {
        font-size: 9px;
      }
      .build-count {
        font-weight: bold;
        font-size: 8px;
      }
      .build-count-chip {
        padding: 0 3px;
      }
      .build-button img {
        width: 24px;
        height: 24px;
      }
      .build-cost img {
        width: 10px;
        height: 10px;
      }
    }
  `;

  @state()
  private _hidden = true;

  /** The unit whose card shows under the grid. */
  @state()
  private hovered: UnitType | null = null;

  /**
   * Direct build/upgrade multiplier (x1, x5, x15). Shared with the placement
   * ghost's bar and the multiplier hotkeys through uiState, so every place
   * shows and uses the same amount.
   */
  private get buildAmount(): number {
    return Math.max(1, this.uiState?.upgradeMultiplier || 1);
  }

  private set buildAmount(amount: number) {
    if (this.uiState) this.uiState.upgradeMultiplier = amount;
    this.requestUpdate();
  }

  private isUpgradable(unitType: PlayerBuildableUnitType): boolean {
    return Boolean(this.game?.config()?.unitInfo?.(unitType)?.upgradable);
  }

  private effectiveAmount(bu: BuildableUnit, requested = 1): number {
    if (requested <= 1 || !this.isUpgradable(bu.type)) return 1;
    const maxLevel = this.game?.config()?.maxStructureLevel?.() ?? 15;
    if (bu.canUpgrade !== false && !this.uiState?.preventStacking) {
      const existing = this.game?.unit?.(bu.canUpgrade);
      if (existing !== undefined) {
        return Math.min(requested, Math.max(1, maxLevel - existing.level()));
      }
    }
    return Math.min(requested, maxLevel);
  }

  public canBuildOrUpgrade(item: BuildItemDisplay, amount = 1): boolean {
    const player = this.game?.myPlayer();
    if (
      player === null ||
      player === undefined ||
      this.playerBuildables === null
    ) {
      return false;
    }
    const unit = this.playerBuildables.find((u) => u.type === item.unitType);
    if (!unit) return false;
    const allowed = this.uiState.preventStacking
      ? unit.canBuild !== false
      : unit.canBuild !== false || unit.canUpgrade !== false;
    if (!allowed) return false;
    const eff = this.effectiveAmount(unit, amount);
    if (eff > 1) {
      return player.gold() >= bulkCost(unit, eff);
    }
    return true;
  }

  public cost(item: BuildItemDisplay, amount = 1): Gold {
    for (const bu of this.playerBuildables ?? []) {
      if (bu.type === item.unitType) {
        const eff = this.effectiveAmount(bu, amount);
        return eff > 1 ? bulkCost(bu, eff) : bu.cost;
      }
    }
    return 0n;
  }

  public count(item: BuildItemDisplay): string {
    const player = this.game?.myPlayer();
    if (!player) {
      return "?";
    }

    return player.totalUnitLevels(item.unitType).toString();
  }

  public sendBuildOrUpgrade(
    buildableUnit: BuildableUnit,
    tile: TileRef,
    amount = 1,
  ): void {
    const eff = this.effectiveAmount(buildableUnit, amount);
    if (buildableUnit.canUpgrade !== false && !this.uiState.preventStacking) {
      this.eventBus.emit(
        new SendUpgradeStructureIntentEvent(
          buildableUnit.canUpgrade,
          buildableUnit.type,
          eff,
        ),
      );
    } else if (buildableUnit.canBuild !== false) {
      const rocketDirectionUp =
        buildableUnit.type === UnitType.AtomBomb ||
        buildableUnit.type === UnitType.HydrogenBomb
          ? this.uiState.rocketDirectionUp
          : undefined;
      this.eventBus.emit(
        new BuildUnitIntentEvent(
          buildableUnit.type,
          tile,
          rocketDirectionUp,
          eff > 1 ? eff : undefined,
        ),
      );
    }
    this.hideMenu();
  }

  render() {
    // A multiplier picked with the hotkeys (x10, x20…) shows as its own chip.
    const amountChoices = [1, ...STRUCTURE_BULK_STEPS];
    if (!amountChoices.includes(this.buildAmount)) {
      amountChoices.push(this.buildAmount);
    }
    return html`
      <div
        class="build-menu ${this._hidden ? "hidden" : ""}"
        @contextmenu=${(e: MouseEvent) => e.preventDefault()}
      >
        ${this.filteredBuildTable.map(
          (row) => html`
            <div class="build-row">
              ${row.map((item) => {
                const buildableUnit = this.playerBuildables?.find(
                  (bu) => bu.type === item.unitType,
                );
                if (buildableUnit === undefined) {
                  return html``;
                }
                const eff = this.effectiveAmount(
                  buildableUnit,
                  this.buildAmount,
                );
                const enabled = this.canBuildOrUpgrade(item, this.buildAmount);
                return html`
                  <button
                    class="build-button"
                    @click=${() =>
                      this.sendBuildOrUpgrade(
                        buildableUnit,
                        this.clickedTile,
                        this.buildAmount,
                      )}
                    @mouseenter=${() => (this.hovered = item.unitType)}
                    @focus=${() => (this.hovered = item.unitType)}
                    ?disabled=${!enabled}
                    title=${enabled ? "" : this.whyNot(buildableUnit, eff)}
                  >
                    ${
                      eff > 1
                        ? html`<span class="build-mult-badge">x${eff}</span>`
                        : ""
                    }
                    <img
                      src=${item.icon}
                      alt="${item.unitType}"
                      width="40"
                      height="40"
                    />
                    <span class="build-name">
                      ${item.key && translateText(item.key)}
                    </span>
                    <span class="build-description"
                      >${
                        item.description && translateText(item.description)
                      }</span
                    >
                    <span class="build-cost" translate="no">
                      ${renderNumber(
                        this.game && this.game.myPlayer()
                          ? this.cost(item, this.buildAmount)
                          : 0,
                      )}
                      <img
                        src=${goldCoinIcon}
                        alt="gold"
                        width="12"
                        height="12"
                        class="align-middle"
                      />
                    </span>
                    ${
                      item.countable
                        ? html`<div class="build-count-chip">
                            <span class="build-count">${this.count(item)}</span>
                          </div>`
                        : ""
                    }
                  </button>
                `;
              })}
            </div>
          `,
        )}
        <div class="build-multiplier-bar">
          ${amountChoices.map(
            (amt) => html`
              <button
                type="button"
                class="build-multiplier-btn ${
                  this.buildAmount === amt ? "active" : ""
                }"
                @click=${() => (this.buildAmount = amt)}
              >
                ${translateText("build_menu.upgrade_amount", {
                  amount: amt.toString(),
                })}
              </button>
            `,
          )}
        </div>
        ${this.renderCard()}
      </div>
    `;
  }

  /** Why a unit can't be built here and now. */
  private whyNot(bu: BuildableUnit, amount = 1): string {
    if (bu.techLocked) {
      const research = researchNeeded(bu.type);
      return research === null
        ? translateText("frente.tech.needs_research")
        : translateText("frente.guide.locked", { research });
    }
    const gold = this.game?.myPlayer()?.gold() ?? 0n;
    const need = amount > 1 ? bulkCost(bu, amount) : bu.cost;
    if (gold < need) return translateText("build_menu.not_enough_money");
    return translateText("frente.guide.cant_here");
  }

  /**
   * Frente Orbital: the card of the hovered unit — what it does, what it
   * needs and what beats it, plus why it can't be built right now.
   */
  private renderCard() {
    const entry = this.hovered === null ? undefined : guideEntry(this.hovered);
    if (entry === undefined) {
      return html`<div class="unit-card unit-card-empty">
        ${translateText("frente.guide.hover_hint")}
      </div>`;
    }
    const text = guideText(entry.id);
    const bu = this.playerBuildables?.find((b) => b.type === entry.type);
    const eff = bu ? this.effectiveAmount(bu, this.buildAmount) : 1;
    const enabled =
      bu !== undefined &&
      this.canBuildOrUpgrade(
        { unitType: bu.type, icon: entry.icon },
        this.buildAmount,
      );
    return html`<div class="unit-card">
      <div class="unit-card-head">
        <img src=${assetUrl(entry.icon)} alt="" width="22" height="22" />
        ${translateText(`unit_type.${entry.id}`)}
      </div>
      <div>${text.what}</div>
      <div class="unit-card-row">
        <span class="unit-card-label"
          >${translateText("frente.guide.needs")}</span
        >${text.needs}
      </div>
      <div class="unit-card-row">
        <span class="unit-card-label"
          >${translateText("frente.guide.counter")}</span
        >${text.counter}
      </div>
      ${this.renderShieldLevels(entry.type, bu)}
      ${
        bu !== undefined && !enabled
          ? html`<div
              class=${bu.techLocked ? "unit-card-lock" : "unit-card-why"}
            >
              ${bu.techLocked ? "🔬 " : "⛔ "}${this.whyNot(bu, eff)}
            </div>`
          : ""
      }
    </div>`;
  }

  /** The pulse shield's values now, at its next level, and the price. */
  private renderShieldLevels(type: UnitType, bu: BuildableUnit | undefined) {
    if (type !== UnitType.PulseShield || bu === undefined) return "";
    const existing =
      bu.canUpgrade === false || this.uiState?.preventStacking
        ? undefined
        : this.game.unit(bu.canUpgrade);
    return pulseShieldPanel(
      this.game.config(),
      existing?.level() ?? 0,
      bu.cost,
    );
  }

  hideMenu() {
    this._hidden = true;
    this.requestUpdate();
  }

  showMenu(clickedTile: TileRef) {
    this.clickedTile = clickedTile;
    this._hidden = false;
    this.hovered = null;
    void this.refresh();
  }

  private refresh() {
    const refresh = this.game
      .myPlayer()
      ?.buildables(this.clickedTile, BuildMenus.types)
      .then((buildables) => {
        this.playerBuildables = buildables;
        this.requestUpdate();
      })
      .catch((error) => {
        // Retain the last successful snapshot, including newer overlapping replies.
        console.warn("Failed to refresh build menu", error);
      });

    // remove disabled buildings from the buildtable
    this.filteredBuildTable = this.getBuildableUnits();
    return refresh;
  }

  private getBuildableUnits(): BuildItemDisplay[][] {
    return buildTable.map((row) =>
      row.filter((item) => !this.game?.config()?.isUnitDisabled(item.unitType)),
    );
  }

  get isVisible() {
    return !this._hidden;
  }
}
