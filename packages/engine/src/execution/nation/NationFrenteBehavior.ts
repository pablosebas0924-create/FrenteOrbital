import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  Difficulty,
  Gold,
  Relation,
  Structures,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { CHANCE_SCALE } from "@openfront/engine-lib/configuration/PulseShieldRules";
import {
  TECH_TREE,
  TechBranch,
} from "@openfront/engine-lib/configuration/TechTree";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { Game, Player, Unit } from "../../game/Game";
import { ConstructionExecution } from "../ConstructionExecution";
import { fightersOn } from "../FighterExecution";
import { ResearchExecution } from "../ResearchExecution";
import { shieldOver } from "../StrikeUtil";
import type { NationStructureBehavior } from "./NationStructureBehavior";
import { runawayLeaderToNuke } from "./NationUtils";

/** How much a railgun hit on each enemy structure is worth (per level). */
const STRUCTURE_VALUE: Partial<Record<UnitType, number>> = {
  [UnitType.City]: 3,
  [UnitType.Factory]: 3,
  [UnitType.Port]: 3,
  [UnitType.MissileSilo]: 6,
  [UnitType.SAMLauncher]: 4,
  [UnitType.DefensePost]: 1,
  [UnitType.Airport]: 3,
  [UnitType.MilitaryBase]: 4,
  [UnitType.PulseShield]: 3,
  [UnitType.Railgun]: 10,
};

/** A railgun shot must be worth at least this much, keyed by difficulty. */
const RAILGUN_MIN_SCORE: Record<Difficulty, number> = {
  [Difficulty.Easy]: 40,
  [Difficulty.Medium]: 25,
  [Difficulty.Hard]: 18,
  [Difficulty.Impossible]: 14,
};

/** Fighters wanted per military base when nothing threatens us. */
const FIGHTERS_PER_BASE: Record<Difficulty, number> = {
  [Difficulty.Easy]: 1,
  [Difficulty.Medium]: 1,
  [Difficulty.Hard]: 2,
  [Difficulty.Impossible]: 2,
};

/** Aircraft carriers a nation keeps, keyed by difficulty. */
const CARRIERS: Record<Difficulty, number> = {
  [Difficulty.Easy]: 0,
  [Difficulty.Medium]: 1,
  [Difficulty.Hard]: 1,
  [Difficulty.Impossible]: 2,
};

/** Enemy aircraft or ships this close to a base count as a threat. */
const THREAT_RANGE = 110;

/** Grid step (tiles) when checking the blast for friendly land. */
const LAND_SAMPLE_STEP = 5;

/** Submarines each difficulty keeps (they carry the MIRVs). */
const SUBMARINES: Record<Difficulty, number> = {
  [Difficulty.Easy]: 0,
  [Difficulty.Medium]: 1,
  [Difficulty.Hard]: 2,
  [Difficulty.Impossible]: 2,
};

/** Candidate railgun aim points sampled per decision. */
const RAILGUN_CANDIDATES = 40;

/**
 * Frente Orbital — how nations use the new units: keep fighters at their bases (more when enemy aircraft or ships come close),
 * deploy aircraft carriers off their coast and fire the railgun at the
 * target that hurts their enemies most without hitting themselves or their
 * friends. Buildings (airports, bases, railgun, pulse shields) are placed by
 * NationStructureBehavior. Stateless: every decision is made from the game
 * state, with the nation's shared PRNG.
 */
export class NationFrenteBehavior {
  constructor(
    private random: PseudoRandom,
    private game: Game,
    private player: Player,
    private structures: NationStructureBehavior,
  ) {}

  /** At most one action per call. */
  act(): boolean {
    return (
      this.maybeResearch() ||
      this.maybeFireRailgun() ||
      this.maybeSendFighter() ||
      this.maybeDeployCarrier() ||
      this.maybeDeploySubmarine()
    );
  }

  // ---------------------------------------------------------------------
  // Tech tree
  // ---------------------------------------------------------------------

  /**
   * Researches in a sensible order: the basics of each branch first, then
   * what its difficulty makes it want (submarines before MIRVs), with pulse
   * shields moved up as soon as a rival owns a railgun.
   */
  private maybeResearch(): boolean {
    const game = this.game;
    if (!game.config().techTreeEnabled() || this.player.research() !== null) {
      return false;
    }
    const levels = this.player.techLevels();
    const order: [TechBranch, number][] = [
      ["naval", 1],
      ["nuclear", 1],
      ["air", 1],
      ["air", 2],
      ["naval", 2],
      ["nuclear", 2],
      ["energy", 1],
      ["naval", 3],
      ["energy", 2],
      ["air", 3],
    ];
    // Civil defence only matters with natural phenomena and crises on; a
    // nation in a crisis wants the relief first.
    if (game.config().randomEvents().enabled) {
      order.splice(4, 0, ["civil", 1]);
      order.splice(9, 0, ["civil", 2]);
      if (game.frenteWeather()?.inCrisis(this.player.smallID())) {
        order.unshift(["civil", 1], ["civil", 2]);
      }
    }
    const railgunThreat = game
      .players()
      .some(
        (p) =>
          p !== this.player &&
          this.isEnemy(p) &&
          p.units(UnitType.Railgun).length > 0,
      );
    if (railgunThreat) order.unshift(["energy", 1]);
    // Easy nations only learn the first steps.
    const maxLevel = this.difficulty() === Difficulty.Easy ? 1 : 3;
    for (const [branch, level] of order) {
      if (level > maxLevel || levels[branch] >= level) continue;
      if (levels[branch] !== level - 1) continue;
      const next = TECH_TREE[branch][level - 1];
      if (next === undefined) continue;
      const need = (next.cost * 13n) / 10n;
      if (this.structures.frenteSpendableGold() < need) return false;
      game.addExecution(new ResearchExecution(this.player, branch));
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------
  // Submarines (the only MIRV launchers)
  // ---------------------------------------------------------------------

  private maybeDeploySubmarine(): boolean {
    const wanted = SUBMARINES[this.difficulty()];
    if (
      wanted === 0 ||
      this.player.units(UnitType.Submarine).length >= wanted ||
      this.player.unitsOwned(UnitType.City) < 5 ||
      !this.canAfford(UnitType.Submarine, 1.5)
    ) {
      return false;
    }
    const ports = this.player
      .units(UnitType.Port)
      .filter((p) => p.isActive() && !p.isUnderConstruction());
    if (ports.length === 0) return false;
    const port = this.random.randElement(ports);
    const spot = this.seaSpotNear(port.tile(), UnitType.Submarine);
    return spot !== null && this.build(UnitType.Submarine, spot);
  }

  private difficulty(): Difficulty {
    return this.game.config().gameConfig().difficulty;
  }

  private cost(type: UnitType): Gold {
    return this.game.unitInfo(type).cost(this.game, this.player);
  }

  /** Spare gold covers `type` with a margin. */
  private canAfford(type: UnitType, margin = 1.2): boolean {
    if (this.game.config().isUnitDisabled(type)) return false;
    const cost = this.cost(type);
    const need = BigInt(Math.ceil(Number(cost) * margin));
    return this.structures.frenteSpendableGold() >= need;
  }

  private build(type: UnitType, tile: TileRef): boolean {
    if (this.player.canBuild(type, tile) === false) return false;
    this.game.addExecution(new ConstructionExecution(this.player, type, tile));
    return true;
  }

  private isEnemy(other: Player): boolean {
    return (
      other !== this.player &&
      !this.player.isFriendly(other) &&
      !this.player.isOnSameTeam(other)
    );
  }

  // ---------------------------------------------------------------------
  // Railgun
  // ---------------------------------------------------------------------

  /** Players worth shooting: hostile ones, attackers and a runaway leader. */
  private railgunTargets(): Player[] {
    const targets = new Set<Player>();
    for (const { player, relation } of this.player.allRelationsSorted()) {
      if (relation <= Relation.Distrustful && this.isEnemy(player)) {
        targets.add(player);
      }
    }
    for (const attack of this.player.incomingAttacks()) {
      const attacker = attack.attacker();
      if (this.isEnemy(attacker)) targets.add(attacker);
    }
    const leader = runawayLeaderToNuke(this.game, this.player);
    if (leader !== null) targets.add(leader);
    return [...targets].filter((p) => p.isAlive());
  }

  private maybeFireRailgun(): boolean {
    const game = this.game;
    const gun = this.player
      .units(UnitType.Railgun)
      .find(
        (g) => g.isActive() && !g.isUnderConstruction() && !g.isInCooldown(),
      );
    if (gun === undefined || !this.canAfford(UnitType.RailgunShot, 1)) {
      return false;
    }
    const targets = this.railgunTargets();
    if (targets.length === 0) return false;

    // Aim points: enemy structures, plus a few tiles of their land.
    const candidates: TileRef[] = [];
    for (const t of targets) {
      for (const u of t.units(Structures.types)) {
        if (u.isActive()) candidates.push(u.tile());
      }
    }
    // A random sample of RAILGUN_CANDIDATES (partial Fisher-Yates: linear,
    // where removing the rest one by one was quadratic).
    if (candidates.length > RAILGUN_CANDIDATES) {
      for (let i = 0; i < RAILGUN_CANDIDATES; i++) {
        const j = this.random.nextInt(i, candidates.length);
        const tmp = candidates[i];
        candidates[i] = candidates[j];
        candidates[j] = tmp;
      }
      candidates.length = RAILGUN_CANDIDATES;
    }
    if (candidates.length === 0) return false;

    const outer = game.config().railgunMagnitude().outer;
    let best: TileRef | null = null;
    let bestScore = 0;
    for (const tile of candidates) {
      const score = this.railgunScore(tile, outer, targets);
      if (score > bestScore) {
        best = tile;
        bestScore = score;
      }
    }
    if (best === null || bestScore < RAILGUN_MIN_SCORE[this.difficulty()]) {
      return false;
    }
    return this.build(UnitType.RailgunShot, best);
  }

  /** Damage to enemies at `tile`, or -1 when it would hurt us or a friend. */
  private railgunScore(
    tile: TileRef,
    radius: number,
    targets: Player[],
  ): number {
    const game = this.game;
    const r2 = radius * radius;
    const targetSet = new Set(targets);
    let score = 0;
    for (const { unit } of game.nearbyUnits(tile, radius, Structures.types)) {
      if (game.euclideanDistSquared(tile, unit.tile()) > r2) continue;
      const owner = unit.owner();
      if (owner === this.player || !this.isEnemy(owner)) return -1;
      const value = STRUCTURE_VALUE[unit.type()] ?? 1;
      score += value * unit.level() * (targetSet.has(owner) ? 1 : 0.3);
    }
    // Our own or friendly land under the blast (sampled on a grid): don't.
    const cx = game.x(tile);
    const cy = game.y(tile);
    for (let dy = -radius; dy <= radius; dy += LAND_SAMPLE_STEP) {
      for (let dx = -radius; dx <= radius; dx += LAND_SAMPLE_STEP) {
        if (dx * dx + dy * dy > r2) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (!game.isValidCoord(x, y)) continue;
        const o = game.owner(game.ref(x, y));
        if (o.isPlayer() && !this.isEnemy(o)) return -1;
      }
    }
    // An enemy pulse shield over the target turns most slugs away: only
    // worth it if the prize is big.
    const shield = shieldOver(game, tile, this.player);
    if (shield !== null) {
      const { fail } = game.config().pulseShieldOdds(shield.level());
      score *= fail / CHANCE_SCALE;
    }
    return score;
  }

  // ---------------------------------------------------------------------
  // Fighters
  // ---------------------------------------------------------------------

  private homes(): Unit[] {
    return [
      ...this.player
        .units(UnitType.MilitaryBase)
        .filter((b) => b.isActive() && !b.isUnderConstruction()),
      ...this.player
        .units(UnitType.AircraftCarrier)
        .filter(
          (c) =>
            c.isActive() &&
            fightersOn(this.player, c) <
              this.game.config().maxFightersPerCarrier(),
        ),
    ];
  }

  /** The nearest enemy aircraft or ship to one of our homes, if close. */
  private threatNear(homes: Unit[]): { home: Unit; tile: TileRef } | null {
    const types = [
      UnitType.Fighter,
      UnitType.CargoPlane,
      UnitType.Warship,
      UnitType.AircraftCarrier,
      UnitType.TransportShip,
    ];
    for (const home of homes) {
      const near = this.game.nearbyUnits(home.tile(), THREAT_RANGE, types);
      for (const { unit } of near) {
        if (this.isEnemy(unit.owner())) {
          return { home, tile: unit.tile() };
        }
      }
    }
    return null;
  }

  private maybeSendFighter(): boolean {
    if (!this.canAfford(UnitType.Fighter)) return false;
    const homes = this.homes();
    if (homes.length === 0) return false;
    const bases = this.player
      .units(UnitType.MilitaryBase)
      .filter((b) => b.isActive() && !b.isUnderConstruction()).length;
    const carriers = this.player.units(UnitType.AircraftCarrier).length;
    const threat = this.threatNear(homes);
    let wanted = bases * FIGHTERS_PER_BASE[this.difficulty()] + carriers * 2;
    if (threat !== null) wanted += bases + carriers;
    if (this.player.units(UnitType.Fighter).length >= wanted) return false;
    // Take off from the home nearest the threat (or any home with room).
    const home = threat?.home ?? this.random.randElement(homes);
    return this.build(UnitType.Fighter, home.tile());
  }

  // ---------------------------------------------------------------------
  // Aircraft carriers
  // ---------------------------------------------------------------------

  private maybeDeployCarrier(): boolean {
    const wanted = CARRIERS[this.difficulty()];
    if (
      wanted === 0 ||
      this.player.units(UnitType.AircraftCarrier).length >= wanted ||
      this.player.unitsOwned(UnitType.City) < 6 ||
      !this.canAfford(UnitType.AircraftCarrier, 1.5)
    ) {
      return false;
    }
    const ports = this.player
      .units(UnitType.Port)
      .filter((p) => p.isActive() && !p.isUnderConstruction());
    if (ports.length === 0) return false;
    const port = this.random.randElement(ports);
    const spot = this.seaSpotNear(port.tile());
    return spot !== null && this.build(UnitType.AircraftCarrier, spot);
  }

  /** Open water 12-30 tiles off a port, toward the nearest enemy if any. */
  private seaSpotNear(
    portTile: TileRef,
    type: UnitType = UnitType.AircraftCarrier,
  ): TileRef | null {
    const game = this.game;
    const px = game.x(portTile);
    const py = game.y(portTile);
    for (let attempt = 0; attempt < 30; attempt++) {
      const dist = this.random.nextInt(12, 31);
      const dx = this.random.nextInt(-dist, dist + 1);
      const dy = this.random.nextInt(-dist, dist + 1);
      const x = px + dx;
      const y = py + dy;
      if (!game.isValidCoord(x, y)) continue;
      const t = game.ref(x, y);
      if (!game.isWater(t) || game.isShore(t)) continue;
      if (this.player.canBuild(type, t) === false) continue;
      return t;
    }
    return null;
  }
}
