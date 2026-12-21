import {
  Difficulty,
  GameType,
  PlayerType,
  Tick,
  UnitInfo,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { PlayerLike } from "@openfront/engine-api/game/ReadViews";
import { GameConfig } from "@openfront/engine-api/Schemas";
import { pow } from "../DetMath";
import { DoomsdayClockSpeed } from "../game/DoomsdayClock";
import { assertNever } from "../Util";
import { ALIEN_STRUCTURES } from "./AlienRules";
import {
  percentOf,
  type PlanetRules,
  planetRules,
  scaled,
} from "./PlanetRules";
import type { ShieldChances } from "./PulseShieldRules";
import { pulseShieldChances, pulseShieldRange } from "./PulseShieldRules";

export interface NukeMagnitude {
  inner: number;
  outer: number;
}

const DEFAULT_SPAWN_IMMUNITY_TICKS = 5 * 10;

/** SAM launcher construction duration in ticks (non-instant-build). */
export const SAM_CONSTRUCTION_TICKS = 30 * 10;

// Doomsday Clock tunables (anti-stall). Off unless enabled in GameConfig.
// Times in seconds. The required map share rises in waves (levels + times in
// DoomsdayClock.ts, chosen by `speed`). A side caught below the bar gets a
// warnSeconds cooldown ("Danger, decay in Xs"), then troops bleed DOWN TO A
// FLOOR (drainFloorPercent of max), not to zero: the warn (30s) + the linear
// drain (~90s from full troops, sooner with fewer troops or a shrinking
// territory) make ~2 minutes from caught to the floor. A doomed side is crippled
// to 5% of max, not eliminated, so a brief dip below the bar is recoverable (the
// drain stops the moment it climbs back); the rising bar still guarantees a
// finish by squeezing territory and leaving the doomed side easy to conquer.
const DOOMSDAY_CLOCK_DEFAULTS = {
  enabled: false,
  speed: "normal" as DoomsdayClockSpeed,
  warnSeconds: 30, // cooldown (the flashing danger cue) before decay begins
  drainStartPercent: 2, // starts bleeding at once (already beats troop income)
  drainMaxPercent: 5,
  drainRampSeconds: 90, // ramps LINEARLY to the max over this long
  drainFloorPercent: 5, // drain settles here: crippled to 5% of max, never wiped
  // The floor decays start -> drainFloorPercent over floorDecaySeconds, leaving
  // one comeback window with a usable army. It must not be permanent: maxTroops is
  // sublinear (~100k at one tile), so a fixed 40% is ~40k troops on a single tile.
  floorStartPercent: 40,
  floorDecaySeconds: 90,
  // TERRITORY ROT — the finisher, since the drain never kills. rotDeathSeconds is
  // a DEADLINE, not a rate: the territory is gone this long after the skull
  // appeared, whatever it holds. 0 disables rot. Timeline:
  //
  //   0s    skull blinks, warn countdown
  //   30s   skull steady, troops draining              (warnSeconds)
  //   120s  floor at 5%, territory rotting, skull RED  (warn + floorDecay)
  //   150s  nothing left, eliminated                   (rotDeathSeconds)
  rotDeathSeconds: 150,
  // Grainy opening: pinholes across this share of the territory before the holes
  // grow together. Held to a third of the rot window, so shortening the window
  // shortens this too: at 20s the speckle WAS the death rather than its opening.
  rotGrainSeconds: 10,
  rotSpecklePercent: 15,
  // Warships bleed on their OWN gentler start + a STEEP (convex) ramp to a much
  // higher ceiling. A ship caught when its side is first doomed lasts about as
  // long as troops (the low start + no income ≈ the troop net rate), but the rate
  // curves up sharply (warshipDrainCurveExponent), so once a side has been under
  // the clock the full ramp, ships drop to the same floor in ~2s (50%/s), not
  // sunk. Ships only.
  warshipDrainStartPercent: 1,
  warshipDrainMaxPercent: 50,
  warshipDrainCurveExponent: 8, // >1 = convex: stays gentle early, then spikes
};

// Share of the land a side must hold to win, in every game mode.
const PERCENT_TILES_OWNED_TO_WIN = 80;

// Overtime tunables (anti-stalemate). Off unless enabled in GameConfig.
// After startMinutes the percentage of tiles required to win falls from the
// base by dropPercentPerMinute, with no floor: the bar keeps sinking until the
// leading side crosses it, so a stalled game always ends. Only `enabled` and
// `startMinutes` are wire-configurable.
const OVERTIME_DEFAULTS = {
  enabled: false,
  startMinutes: 30,
  dropPercentPerMinute: 2,
};

export class Config {
  private unitInfoCache = new Map<UnitType, UnitInfo>();
  constructor(
    protected _gameConfig: GameConfig,
    private _isReplay: boolean,
    public readonly listed: boolean = false,
    private _spectator: boolean = false,
  ) {}

  isReplay(): boolean {
    return this._isReplay;
  }

  /** True when the player joined the lobby as a spectator (watch-only). */
  isIntentionalSpectator(): boolean {
    return this._spectator;
  }

  traitorDefenseDebuff(): number {
    return 0.5;
  }
  traitorDuration(): number {
    return 30 * 10; // 30 seconds
  }

  // Doomsday Clock config, resolved against defaults. One read per tick.
  doomsdayClockConfig(): typeof DOOMSDAY_CLOCK_DEFAULTS {
    const c = this._gameConfig.doomsdayClock;
    const d = DOOMSDAY_CLOCK_DEFAULTS;
    return {
      enabled: c?.enabled ?? d.enabled,
      speed: c?.speed ?? d.speed,
      // Drain/warn tuning is internal (not wire-configurable): always defaults.
      warnSeconds: d.warnSeconds,
      drainStartPercent: d.drainStartPercent,
      drainMaxPercent: d.drainMaxPercent,
      drainRampSeconds: d.drainRampSeconds,
      drainFloorPercent: d.drainFloorPercent,
      floorStartPercent: d.floorStartPercent,
      floorDecaySeconds: d.floorDecaySeconds,
      rotDeathSeconds: d.rotDeathSeconds,
      rotGrainSeconds: d.rotGrainSeconds,
      rotSpecklePercent: d.rotSpecklePercent,
      warshipDrainStartPercent: d.warshipDrainStartPercent,
      warshipDrainMaxPercent: d.warshipDrainMaxPercent,
      warshipDrainCurveExponent: d.warshipDrainCurveExponent,
    };
  }
  // Overtime config, resolved against defaults.
  overtimeConfig(): typeof OVERTIME_DEFAULTS {
    const c = this._gameConfig.overtime;
    const d = OVERTIME_DEFAULTS;
    return {
      enabled: c?.enabled ?? d.enabled,
      startMinutes: c?.startMinutes ?? d.startMinutes,
      // The drop rate is internal (not wire-configurable): always the default.
      dropPercentPerMinute: d.dropPercentPerMinute,
    };
  }
  spawnImmunityDuration(): Tick {
    return (
      this._gameConfig.spawnImmunityDuration ?? DEFAULT_SPAWN_IMMUNITY_TICKS
    );
  }
  nationSpawnImmunityDuration(): Tick {
    return DEFAULT_SPAWN_IMMUNITY_TICKS;
  }
  hasExtendedSpawnImmunity(): boolean {
    return this.spawnImmunityDuration() > DEFAULT_SPAWN_IMMUNITY_TICKS;
  }

  gameConfig(): GameConfig {
    return this._gameConfig;
  }

  /** Frente Orbital: the rules of the world this game is on (PlanetRules). */
  planet(): PlanetRules {
    return planetRules(this._gameConfig.gameMap);
  }

  cityTroopIncrease(): number {
    return scaled(250_000, this.planet().cityTroopsPercent);
  }
  msPerTick(): number {
    return 100;
  }
  SAMCooldown(): number {
    return 90;
  }
  SiloCooldown(): number {
    return 90;
  }

  // ---------------------------------------------------------------------
  // Frente Orbital tuning (ticks are 100 ms)
  // ---------------------------------------------------------------------

  /** Tiles a cargo plane flies per tick. */
  cargoPlaneSpeed(): number {
    return scaled(4, this.planet().flightSpeedPercent);
  }
  /** Ticks between cargo plane departures from a level-1 airport. */
  cargoPlaneInterval(): number {
    return 120;
  }
  /** Tiles a fighter flies per tick. */
  fighterSpeed(): number {
    return scaled(5, this.planet().flightSpeedPercent);
  }
  /** How far (tiles) fighters hunt from their home. */
  fighterPatrolRange(): number {
    return 90;
  }
  /** Radius (tiles) of the patrol orbit around the base or carrier. */
  fighterOrbitRadius(): number {
    return 45;
  }
  /** Tiles per tick while orbiting (they speed up to attack). */
  fighterOrbitSpeed(): number {
    return 2;
  }
  maxFightersPerCarrier(): number {
    return 4;
  }
  /** Gun range (tiles) of a fighter. */
  fighterGunRange(): number {
    return 14;
  }
  /** Ticks between fighter bursts. */
  fighterShotCooldown(): number {
    return 15;
  }
  /** Health per tick a fighter (or carrier) recovers while docked. */
  dockedRepairPerTick(): number {
    return 25;
  }
  /** Frente Orbital: what MIRVs launch from (only submarines). */
  mirvLauncher(): UnitType.Submarine | UnitType.MissileSilo {
    return UnitType.Submarine;
  }
  /** Submarines a player may have at once. */
  maxSubmarines(): number {
    return 2;
  }
  /** An enemy warship, carrier or SAM radar this close spots a submarine. */
  submarineSpotRange(): number {
    return 10;
  }
  /** Ticks a submarine stays surfaced after launching or firing. */
  submarineSurfaceTicks(): number {
    return 50;
  }
  submarineTorpedoRange(): number {
    return 25;
  }
  submarineTorpedoCooldown(): number {
    return 25;
  }
  maxAircraftCarriers(): number {
    return 2;
  }
  /** Flak range (tiles) of a carrier against enemy ships. */
  carrierFlakRange(): number {
    return 30;
  }
  /** Missile range (tiles) of a carrier against enemy aircraft. */
  carrierMissileRange(): number {
    return 45;
  }
  /** Ticks between carrier volleys. */
  carrierShotCooldown(): number {
    return 20;
  }
  /** Tiles a railgun slug travels per tick. */
  railgunShotSpeed(): number {
    return 20;
  }
  /** Ticks (10 s) the railgun charges a slug before it fires. */
  railgunChargeTicks(): number {
    return 100;
  }
  /** Ticks (20 min) the railgun needs between shots. */
  railgunCooldown(): number {
    return 20 * 60 * 10;
  }
  /**
   * Blast of a railgun slug: 75 % of a hydrogen bomb's area (inner 80 /
   * outer 100 scaled by sqrt(0.75)).
   */
  railgunMagnitude(): { inner: number; outer: number } {
    return { inner: 70, outer: 87 };
  }
  /**
   * Ticks (5 min) an EM zone lasts. It shrinks steadily over that time,
   * clearing the scorched ground it leaves behind, until it is gone.
   */
  emFieldLockTicks(): number {
    return 5 * 60 * 10;
  }
  /** Extra gold (%) for trade between allies or teammates. */
  alliedTradeBonusPercent(): number {
    return 15;
  }
  /**
   * Random events (storms, economic crises), with defaults: on, one about
   * every 6 minutes, storms last 3 minutes and crises 2.
   */
  randomEvents(): {
    enabled: boolean;
    everyTicks: number;
    stormTicks: number;
    crisisTicks: number;
    /** Relative weights of each rarity (see FRENTE_PHENOMENA). */
    rarity: {
      common: number;
      uncommon: number;
      rare: number;
      veryRare: number;
    };
    /** Strength of natural phenomena, percent of normal. */
    powerPercent: number;
  } {
    const c = this.gameConfig().randomEvents ?? {};
    return {
      enabled: c.enabled ?? true,
      everyTicks: (c.everyMinutes ?? 6) * 600,
      stormTicks: (c.stormMinutes ?? 3) * 600,
      crisisTicks: (c.crisisMinutes ?? 2) * 600,
      rarity: {
        common: c.common ?? 60,
        uncommon: c.uncommon ?? 25,
        rare: c.rare ?? 12,
        veryRare: c.veryRare ?? 3,
      },
      powerPercent: c.powerPercent ?? 100,
    };
  }
  /** Frente Orbital tech tree (GameConfig.techTree, off unless set). */
  techTreeEnabled(): boolean {
    return this.gameConfig().techTree === true;
  }
  /**
   * Alien invasion: whether one can happen, the chance it does (percent,
   * decided once per game) and how strong it is (percent of normal).
   */
  alienInvasion(): {
    enabled: boolean;
    chance: number;
    strength: number;
    minute: number | null;
  } {
    const c = this.gameConfig().alienInvasion ?? {};
    return {
      enabled: c.enabled ?? true,
      chance: c.chance ?? 35,
      strength: c.strength ?? 100,
      minute: c.minute ?? null,
    };
  }
  /**
   * Credit (GameConfig.debt, off unless enabled): whether nations may borrow,
   * and how long they have to pay back half of each loan (ticks).
   */
  debt(): { enabled: boolean; repayTicks: number } {
    const c = this.gameConfig().debt ?? {};
    return {
      enabled: c.enabled === true,
      repayTicks: (c.repayMinutes ?? 5) * 600,
    };
  }
  /**
   * Most a nation may owe: its land is the collateral (400 gold a tile,
   * between 1M and 20M). Up to 50% of this limit is safe; going past 50%
   * makes the nation increasingly unstable and risks a catastrophe on default.
   */
  debtLimit(tilesOwned: number): bigint {
    return BigInt(Math.min(20_000_000, Math.max(1_000_000, tilesOwned * 400)));
  }
  /** Gold for shooting down an alien ship. */
  alienBounty(): bigint {
    return 400_000n;
  }
  /** How long an invasion lasts before the aliens leave (ticks). */
  alienInvasionTicks(): number {
    return 10 * 60 * 10;
  }
  /**
   * Percent of normal income a nation in an economic crisis earns. With the
   * civil-defence "relief" research the crisis cuts half as much.
   */
  crisisIncomePercent(relief = false): number {
    const percent = 50;
    return relief ? 100 - Math.floor((100 - percent) / 2) : percent;
  }
  /** Ticks of warning before an earthquake strikes. */
  quakeWarningTicks(): number {
    return 100;
  }
  /** Ticks of warning before a volcano erupts. */
  volcanoWarningTicks(): number {
    return 150;
  }
  /** How far ahead (ticks) a hurricane's landfall is forecast. */
  hurricaneForecastTicks(): number {
    return 240;
  }
  /** Highest level any structure can be upgraded to. */
  maxStructureLevel(): number {
    return 15;
  }
  /** Radius (tiles) a pulse shield covers (see PulseShieldRules). */
  pulseShieldRange(level = 1): number {
    return pulseShieldRange(level);
  }
  /**
   * What a pulse shield does to a railgun slug entering its zone, out of
   * CHANCE_SCALE: deflect it to a random spot outside the zone, stop it
   * harmlessly, or fail (the slug lands normally).
   */
  pulseShieldOdds(level = 1): ShieldChances {
    return pulseShieldChances(level);
  }

  defensePostRange(): number {
    return 30;
  }

  isUnitDisabled(unitType: UnitType): boolean {
    return this._gameConfig.disabledUnits?.includes(unitType) ?? false;
  }
  instantBuild(): boolean {
    return this._gameConfig.instantBuild;
  }
  disableAlliances(): boolean {
    // customAllianceDuration === 0 disables alliances (the "custom alliances"
    // control at 0). The legacy boolean is still honored for older configs.
    return (
      this._gameConfig.customAllianceDuration === 0 ||
      (this._gameConfig.disableAlliances ?? false)
    );
  }
  isRandomSpawn(): boolean {
    return this._gameConfig.randomSpawn;
  }
  infiniteTroops(): boolean {
    return this._gameConfig.infiniteTroops;
  }
  donateTroops(): boolean {
    return this._gameConfig.donateTroops;
  }
  trainStationMaxRange(): number {
    return 110;
  }

  unitInfo(type: UnitType): UnitInfo {
    const cached = this.unitInfoCache.get(type);
    if (cached !== undefined) {
      return cached;
    }

    let info: UnitInfo;
    switch (type) {
      case UnitType.Warship:
        info = { maxHealth: 1000 };
        break;
      case UnitType.Shell:
        info = { damage: 250 };
        break;
      case UnitType.Port:
        info = {
          constructionDuration: this.instantBuild() ? 0 : 5 * 10,
          upgradable: true,
        };
        break;
      case UnitType.MissileSilo:
        info = {
          constructionDuration: this.instantBuild() ? 0 : 10 * 10,
          upgradable: true,
        };
        break;
      case UnitType.DefensePost:
        info = { constructionDuration: this.instantBuild() ? 0 : 5 * 10 };
        break;
      case UnitType.SAMLauncher:
        info = {
          constructionDuration: this.instantBuild()
            ? 0
            : SAM_CONSTRUCTION_TICKS,
          upgradable: true,
        };
        break;
      case UnitType.City:
      case UnitType.Factory:
        info = {
          constructionDuration: this.instantBuild() ? 0 : 2 * 10,
          upgradable: true,
        };
        break;
      // Frente Orbital
      case UnitType.Airport:
        // Each level sends cargo planes more often.
        info = {
          constructionDuration: this.instantBuild() ? 0 : 8 * 10,
          upgradable: true,
        };
        break;
      case UnitType.PulseShield:
        // Each level widens the zone and intercepts more (PulseShieldRules).
        info = {
          constructionDuration: this.instantBuild() ? 0 : 12 * 10,
          upgradable: true,
        };
        break;
      case UnitType.MilitaryBase:
        info = {
          constructionDuration: this.instantBuild() ? 0 : 10 * 10,
          upgradable: true,
        };
        break;
      case UnitType.Railgun:
        info = { constructionDuration: this.instantBuild() ? 0 : 30 * 10 };
        break;
      case UnitType.CargoPlane:
        info = { maxHealth: 300 };
        break;
      case UnitType.Fighter:
        info = { maxHealth: 1500 };
        break;
      case UnitType.AircraftCarrier:
        info = { maxHealth: 6000 };
        break;
      case UnitType.Submarine:
        info = { maxHealth: 1200 };
        break;
      case UnitType.AlienShip:
        info = { maxHealth: 2500 };
        break;
      case UnitType.AlienNest:
      case UnitType.AlienIncubator:
      case UnitType.AlienExtractor:
      case UnitType.AlienTower:
      case UnitType.AlienShieldGenerator:
      case UnitType.AlienBeacon:
        // Level 1; see alienStructureHealth for the rest.
        info = { maxHealth: ALIEN_STRUCTURES[type].health };
        break;
      case UnitType.EMField:
        // Health tracks how much of the zone is left (1000 = full size).
        info = { maxHealth: 1000 };
        break;
      case UnitType.RailgunShot:
        info = {};
        break;
      case UnitType.TransportShip:
      case UnitType.SAMMissile:
      case UnitType.AtomBomb:
      case UnitType.HydrogenBomb:
      case UnitType.MIRV:
      case UnitType.MIRVWarhead:
      case UnitType.TradeShip:
      case UnitType.Train:
        info = {};
        break;
      default:
        assertNever(type);
    }

    this.unitInfoCache.set(type, info);
    return info;
  }

  private hasInfiniteTroopsFor(player: PlayerLike): boolean {
    if (this.infiniteTroops()) return true;
    return (
      (this._gameConfig.hostCheats?.infiniteTroops ?? false) &&
      player.isLobbyCreator()
    );
  }
  deletionMarkDuration(): Tick {
    return 30 * 10;
  }

  deleteUnitCooldown(): Tick {
    return 30 * 10;
  }
  allianceRequestDuration(): Tick {
    return 20 * 10;
  }
  allianceDuration(): Tick {
    // Host can set a custom alliance duration in minutes (1-15); 0 disables
    // alliances (see disableAlliances). Falls back to the 5 minute default.
    const m = this._gameConfig.customAllianceDuration;
    if (typeof m === "number" && m > 0) return m * 60 * 10;
    return 300 * 10; // 5 minutes.
  }

  // The win bar in tenths of a percent (800 = 80.0%). Integer math, so the
  // sim's check is exact; a host can set the base to any tenth (see
  // GameConfig.winThresholdTenths).
  percentageTilesOwnedToWinTenths(elapsedGameSeconds: number): number {
    const base =
      this._gameConfig.winThresholdTenths ?? PERCENT_TILES_OWNED_TO_WIN * 10;
    const sd = this.overtimeConfig();
    if (!sd.enabled) {
      return base;
    }
    // Whole seconds only: elapsedGameSeconds is ticks/10 and can carry a
    // fractional part. The bar moves in WHOLE percentage points (one step
    // every 60/dropPercentPerMinute seconds), so the HUD shows exactly the
    // integer the sim checks — and integer math is trivially deterministic.
    const secondsPastStart =
      Math.floor(elapsedGameSeconds) - sd.startMinutes * 60;
    if (secondsPastStart <= 0) {
      return base;
    }
    return Math.max(
      0,
      base - Math.floor((secondsPastStart * sd.dropPercentPerMinute) / 60) * 10,
    );
  }

  // The same bar as a percentage, for display (80, or 75.5 for a custom one).
  percentageTilesOwnedToWin(elapsedGameSeconds: number): number {
    return this.percentageTilesOwnedToWinTenths(elapsedGameSeconds) / 10;
  }
  armyLimitWarningThreshold(): number {
    return 0.8;
  }
  numSpawnPhaseTurns(): number {
    if (this._gameConfig.gameType === GameType.Singleplayer) {
      return 100;
    }
    if (this.isRandomSpawn()) {
      return 150;
    }
    return 200;
  }

  maxTroops(player: PlayerLike): number {
    return this.troopCap(player, true);
  }

  /** maxTroops without what cities add */
  maxTroopsWithoutCities(player: PlayerLike): number {
    return this.troopCap(player, false);
  }

  private troopCap(player: PlayerLike, withCities: boolean): number {
    const cityTroops = withCities
      ? player
          .units(UnitType.City)
          .filter((u) => !u.isUnderConstruction())
          .map((city) => city.level())
          .reduce((a, b) => a + b, 0) * this.cityTroopIncrease()
      : 0;
    const maxTroops =
      player.type() === PlayerType.Human && this.hasInfiniteTroopsFor(player)
        ? 1_000_000_000
        : percentOf(
            2 * (pow(player.numTilesOwned(), 0.6) * 1000 + 50000),
            this.planet().troopCapPercent,
          ) + cityTroops;

    // The tutorial's nation and tribe never spend troops on attacks: at their
    // usual cap they'd bank more than a new player could beat.
    if (this._gameConfig.tutorial && player.type() !== PlayerType.Human) {
      return maxTroops * 0.1;
    }

    if (player.type() === PlayerType.Bot) {
      return maxTroops / 3;
    }

    if (player.type() === PlayerType.Human) {
      return maxTroops;
    }

    switch (this._gameConfig.difficulty) {
      case Difficulty.Easy:
        return maxTroops * 0.5;
      case Difficulty.Medium:
        return maxTroops * 0.75;
      case Difficulty.Hard:
        return maxTroops * 1; // Like humans
      case Difficulty.Impossible:
        return maxTroops * 1.25;
      default:
        assertNever(this._gameConfig.difficulty);
    }
  }

  troopIncreaseRate(player: PlayerLike): number {
    const max = this.maxTroops(player);

    let toAdd = 10 + pow(player.troops(), 0.73) / 4;
    toAdd = percentOf(toAdd, this.planet().troopGrowthPercent);

    const ratio = 1 - player.troops() / max;
    toAdd *= ratio;

    if (player.type() === PlayerType.Bot) {
      toAdd *= 0.5;
    }

    if (player.type() === PlayerType.Nation) {
      switch (this._gameConfig.difficulty) {
        case Difficulty.Easy:
          toAdd *= 0.9;
          break;
        case Difficulty.Medium:
          toAdd *= 0.95;
          break;
        case Difficulty.Hard:
          toAdd *= 1; // Like humans
          break;
        case Difficulty.Impossible:
          toAdd *= 1.05;
          break;
        default:
          assertNever(this._gameConfig.difficulty);
      }
    }

    return Math.min(player.troops() + toAdd, max) - player.troops();
  }

  nukeMagnitudes(unitType: UnitType): NukeMagnitude {
    switch (unitType) {
      case UnitType.MIRVWarhead:
        return { inner: 12, outer: 18 };
      case UnitType.AtomBomb:
        // The onboarding tutorial's nukes hurt without wiping out a new
        // player's small territory.
        if (this._gameConfig.tutorial) return { inner: 8, outer: 16 };
        return { inner: 12, outer: 30 };
      case UnitType.HydrogenBomb:
        return { inner: 80, outer: 100 };
    }
    throw new Error(`Unknown nuke type: ${unitType}`);
  }

  // Weighted tiles of a player's territory (inner circle 1, outer ring 0.5)
  // a nuke must cover before it breaks the alliance.
  nukeAllianceBreakThreshold(unitType: UnitType): number {
    return unitType === UnitType.HydrogenBomb ? 1000 : 150;
  }

  samRange(level: number): number {
    // rational growth function (level 1 = 70, level 5 just above hydro range, asymptotically approaches 150)
    return this.maxSamRange() - 480 / (level + 5);
  }

  maxSamRange(): number {
    return 150;
  }

  structureMinDist(): number {
    return 15;
  }

  /** Max-health boost per veterancy level, as an integer percent of base max
   *  health. Integer-only to keep the engine deterministic (no float constants). */
  warshipVeterancyHealthBonus(): number {
    return 20;
  }

  allianceExtensionPromptOffset(): number {
    return 300; // 30 seconds before expiration
  }
}
