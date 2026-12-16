import type { Planet } from "@openfront/engine-api/game/FrenteMaps";
import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  PlayerType,
  Structures,
  TerrainType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import {
  FrenteEventKind,
  GameUpdateType,
} from "@openfront/engine-api/game/GameUpdates";
import { hasTechUpgrade } from "@openfront/engine-lib/configuration/TechTree";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { zInt, zRandom } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { FrenteWeather, Hurricane } from "../game/FrenteWeather";
import { Execution, Game, Player, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import { frenteEvent } from "./StrikeUtil";

/** A storm drifts one tile every this many ticks. */
const STORM_STEP_TICKS = 4;
/** A hurricane moves one tile every this many ticks. */
const HURRICANE_STEP_TICKS = 3;
/** Hurricanes and ash clouds act on units this often. */
const EFFECT_TICKS = 5;
/** The client hears about the weather this often while there is some. */
const WEATHER_UPDATE_TICKS = 5;
/** A sea quake raises a tsunami this often (percent). */
const TSUNAMI_CHANCE = 55;
/** Ticks between a sea quake and its tsunami reaching the coast. */
const TSUNAMI_DELAY = 30;

export type Rarity = "common" | "uncommon" | "rare" | "very_rare";

/**
 * Frente Orbital — which phenomenon belongs to which rarity. Tsunamis are
 * rare too, but never drawn on their own: they follow a quake at sea.
 */
export const FRENTE_PHENOMENA: Record<Rarity, readonly string[]> = {
  common: ["storm", "wildfire", "crisis"],
  uncommon: ["quake"],
  rare: ["hurricane"],
  very_rare: ["volcano"],
};

/**
 * The phenomena of each world (see PlanetRules). The Moon has no air and no
 * water: no weather, but meteors and moonquakes. Mars has dust storms (a
 * great planet-wide one now and then), marsquakes and the odd meteor.
 */
export const PLANET_PHENOMENA: Record<
  Planet,
  Record<Rarity, readonly string[]>
> = {
  earth: FRENTE_PHENOMENA,
  moon: {
    common: ["meteor", "crisis"],
    uncommon: ["quake"],
    rare: ["meteor_shower"],
    very_rare: ["meteor_shower"],
  },
  mars: {
    common: ["dust_storm", "crisis"],
    uncommon: ["quake"],
    rare: ["great_dust_storm"],
    very_rare: ["meteor"],
  },
};

/** Meteors are announced this many ticks before they hit. */
export const METEOR_WARNING_TICKS = 60;

const SHIPS = [
  UnitType.Warship,
  UnitType.AircraftCarrier,
  UnitType.Submarine,
  UnitType.TradeShip,
  UnitType.TransportShip,
] as const;
const PLANES = [UnitType.Fighter, UnitType.CargoPlane] as const;
/** Moved by a hurricane's winds (trade and transport ships follow precomputed
 * routes, so they are only battered). */
const PUSHED: ReadonlySet<UnitType> = new Set([
  UnitType.Warship,
  UnitType.AircraftCarrier,
  UnitType.Submarine,
  UnitType.Fighter,
  UnitType.CargoPlane,
]);
/**
 * What a volcano leaves alone: projectiles and zones, and trains (their
 * TrainExecution moves every car, so they go with their stations instead).
 */
const NOT_DESTROYED: ReadonlySet<UnitType> = new Set([
  UnitType.Train,
  UnitType.EMField,
  UnitType.RailgunShot,
  UnitType.AtomBomb,
  UnitType.HydrogenBomb,
  UnitType.MIRV,
  UnitType.MIRVWarhead,
  UnitType.Shell,
  UnitType.SAMMissile,
]);

type Mover = { x: number; y: number; dx: number; dy: number };

/** A quake or eruption that has been announced and strikes at `tick`. */
interface PendingStrike {
  kind: "quake" | "volcano" | "meteor";
  x: number;
  y: number;
  tick: number;
  /** The quake's radius or the eruption's blast radius. */
  radius: number;
  /** How long the eruption's ash cloud lasts (volcanoes only). */
  ashTicks: number;
}

/**
 * Frente Orbital — random events, announced in the battle feed with the
 * colour of their rarity:
 *  - common: storms (slow ships and planes), wildfires (slow the conquest of
 *    burning land) and economic crises (cut a few nations' income);
 *  - uncommon: earthquakes (damage or destroy structures, more near the
 *    epicentre); a quake at sea can raise a tsunami (rare) that wrecks
 *    ports and ships along the nearby coasts;
 *  - rare: hurricanes, born at sea — they drift, grow and fade, push and
 *    batter ships and planes (and can sink them), and on land damage the
 *    coast and slow conquest;
 *  - very rare: volcanic eruptions in the mountains — everything around is
 *    destroyed and an ash cloud keeps planes out of the sky for a while.
 *
 * Quakes, eruptions, tsunamis and a hurricane's landfall are announced
 * before they strike (where, and how soon), and the civil-defence research
 * (see TechTree) halves the damage they do to a nation's structures.
 * Crises hit the strongest nations.
 *
 * How often, which rarity and how strong come from the lobby settings
 * (Config.randomEvents). Deterministic: one seeded PRNG, integer state.
 */
export class RandomEventsExecution implements Execution {
  private active = true;
  private mg: Game;
  private weather: FrenteWeather;
  private random: PseudoRandom;
  private nextEventTick = -1;
  private nextId = 1;
  private hadWeather = false;
  /** Sea quakes' tsunamis waiting to reach the coast, in arrival order. */
  private pendingTsunamis: { x: number; y: number; tick: number }[] = [];
  /** Quakes and eruptions already announced, waiting to strike. */
  private pending: PendingStrike[] = [];

  /**
   * `seed` comes from the game id (GameRunner), so every game gets its own
   * events: seeded from the map alone, every game on a map would see the
   * same phenomena at the same times and places.
   */
  constructor(private seed = 0) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
    this.weather = makeWeather(mg);
    mg.setFrenteWeather(this.weather);
    this.random = new PseudoRandom(this.seed);
    if (!mg.config().randomEvents().enabled) this.active = false;
  }

  tick(ticks: number): void {
    const events = this.mg.config().randomEvents();
    if (this.nextEventTick < 0) {
      this.nextEventTick = ticks + this.gap(events.everyTicks);
    }
    if (ticks >= this.nextEventTick) {
      this.nextEventTick = ticks + this.gap(events.everyTicks);
      this.startPhenomenon(ticks, this.pickRarity());
    }
    // Every announced tsunami arrives, even when a second sea quake comes
    // before the first one's wave.
    while (
      this.pendingTsunamis.length > 0 &&
      ticks >= this.pendingTsunamis[0].tick
    ) {
      const { x, y } = this.pendingTsunamis.shift()!;
      this.tsunami(x, y);
    }
    this.strikePending(ticks);
    this.moveStorms(ticks);
    this.growFires(ticks);
    this.moveHurricanes(ticks);
    this.ashCloud(ticks);
    this.endCrises(ticks);
    this.sendWeather(ticks);
  }

  // ---------------------------------------------------------------------
  // Choosing what happens

  private pickRarity(): Rarity {
    const w = this.mg.config().randomEvents().rarity;
    const weights: [Rarity, number][] = [
      ["common", w.common],
      ["uncommon", w.uncommon],
      ["rare", w.rare],
      ["very_rare", w.veryRare],
    ];
    const total = weights.reduce((s, [, n]) => s + n, 0);
    if (total <= 0) return "common";
    let roll = this.random.nextInt(0, total);
    for (const [rarity, n] of weights) {
      if (roll < n) return rarity;
      roll -= n;
    }
    return "common";
  }

  /** Starts a phenomenon of that rarity (`kind` forces one, for tests). */
  startPhenomenon(ticks: number, rarity: Rarity, kind?: string): void {
    const pool = PLANET_PHENOMENA[this.mg.config().planet().planet][rarity];
    const what = kind ?? pool[this.random.nextInt(0, pool.length)];
    const events = this.mg.config().randomEvents();
    switch (what) {
      case "storm":
        return this.startStorm(ticks, events.stormTicks);
      case "wildfire":
        return this.startFire(ticks, events.stormTicks);
      case "crisis":
        return this.startCrisis(ticks, events.crisisTicks);
      case "quake":
        return this.startQuake(ticks);
      case "hurricane":
        return this.startHurricane(ticks, events.stormTicks);
      case "volcano":
        return this.startVolcano(ticks, events.stormTicks);
      case "meteor":
        return this.startMeteor(ticks, 1);
      case "meteor_shower":
        return this.startMeteor(ticks, 3 + this.random.nextInt(0, 3));
      case "dust_storm":
        return this.startDustStorm(ticks, events.stormTicks, false);
      case "great_dust_storm":
        return this.startDustStorm(ticks, events.stormTicks * 2, true);
    }
  }

  /** The average gap, give or take a third. */
  private gap(every: number): number {
    const spread = Math.floor(every / 3);
    return every - spread + this.random.nextInt(0, spread * 2 + 1);
  }

  /** A size scaled to the map and the phenomena's strength setting. */
  private size(min: number, mapFraction: number): number {
    const mg = this.mg;
    const base = Math.max(
      min,
      Math.floor(Math.min(mg.width(), mg.height()) / mapFraction),
    );
    return Math.max(
      3,
      Math.floor((base * mg.config().randomEvents().powerPercent) / 100),
    );
  }

  private power(value: number): number {
    return Math.floor(
      (value * this.mg.config().randomEvents().powerPercent) / 100,
    );
  }

  /** A random tile that passes `ok`, or the last one tried. */
  private findTile(tries: number, ok: (t: TileRef) => boolean): TileRef {
    const mg = this.mg;
    let tile = mg.ref(0, 0);
    for (let i = 0; i < tries; i++) {
      tile = mg.ref(
        this.random.nextInt(0, mg.width()),
        this.random.nextInt(0, mg.height()),
      );
      if (ok(tile)) return tile;
    }
    return tile;
  }

  private announce(
    kind: FrenteEventKind,
    rarity: Rarity,
    tile: TileRef,
    points?: number[],
  ): void {
    frenteEvent(this.mg, kind, null, null, tile, rarity, points);
  }

  // ---------------------------------------------------------------------
  // Storms (common)

  private startStorm(ticks: number, duration: number): void {
    const mg = this.mg;
    // Storms are born at sea when there is any (that is where ships are).
    const tile = this.findTile(40, (t) => mg.isWater(t));
    const radius = this.size(12, 14) + this.random.nextInt(0, 20);
    this.weather.storms.push({
      id: this.nextId++,
      x: mg.x(tile),
      y: mg.y(tile),
      radius,
      dx: this.random.randElement([-1, 1]),
      dy: this.random.nextInt(-1, 2),
      endTick: ticks + duration,
    });
    this.announce("storm_start", "common", tile);
  }

  /**
   * Mars: a dust storm, born anywhere on the land, bigger than an Earth
   * storm; a great one covers a good part of the planet and lasts twice as
   * long. Besides slowing planes, it slows the conquest of the ground under
   * it (FrenteWeather.dustStorms).
   */
  private startDustStorm(
    ticks: number,
    duration: number,
    great: boolean,
  ): void {
    const mg = this.mg;
    const tile = this.findTile(40, (t) => mg.isLand(t));
    const radius = great
      ? this.size(40, 4)
      : this.size(16, 10) + this.random.nextInt(0, 20);
    this.weather.storms.push({
      id: this.nextId++,
      x: mg.x(tile),
      y: mg.y(tile),
      radius,
      dx: this.random.randElement([-1, 1]),
      dy: this.random.nextInt(-1, 2),
      endTick: ticks + duration,
    });
    this.announce("storm_start", great ? "rare" : "common", tile);
  }

  private moveStorms(ticks: number): void {
    const mg = this.mg;
    const kept = [];
    for (const s of this.weather.storms) {
      if (ticks >= s.endTick) {
        this.announce("storm_end", "common", mg.ref(s.x, s.y));
        continue;
      }
      if (ticks % STORM_STEP_TICKS === 0) {
        this.drift(s);
        // Now and then the wind turns.
        if (this.random.nextInt(0, 150) === 0) {
          s.dy = this.random.nextInt(-1, 2);
        }
      }
      kept.push(s);
    }
    this.weather.storms = kept;
  }

  /** Moves a storm or hurricane one step, bouncing off the map's edges. */
  private drift(s: Mover): void {
    const mg = this.mg;
    s.x += s.dx;
    s.y += s.dy;
    if (s.x <= 0 || s.x >= mg.width() - 1) s.dx = -s.dx;
    if (s.y <= 0 || s.y >= mg.height() - 1) s.dy = -s.dy;
    s.x = Math.min(mg.width() - 1, Math.max(0, s.x));
    s.y = Math.min(mg.height() - 1, Math.max(0, s.y));
  }

  // ---------------------------------------------------------------------
  // Wildfires (common)

  private startFire(ticks: number, duration: number): void {
    const mg = this.mg;
    const tile = this.findTile(80, (t) => {
      const terrain = mg.terrainType(t);
      return (
        mg.isLand(t) &&
        (terrain === TerrainType.Plains || terrain === TerrainType.Highland)
      );
    });
    if (!mg.isLand(tile)) return this.startStorm(ticks, duration);
    this.weather.fires.push({
      id: this.nextId++,
      x: mg.x(tile),
      y: mg.y(tile),
      radius: 2,
      maxRadius: this.size(8, 25) + this.random.nextInt(0, 8),
      endTick: ticks + duration,
    });
    this.announce("fire_start", "common", tile);
  }

  private growFires(ticks: number): void {
    const kept = [];
    for (const f of this.weather.fires) {
      if (ticks >= f.endTick) {
        this.announce("fire_end", "common", this.mg.ref(f.x, f.y));
        continue;
      }
      // Spreads through the vegetation.
      if (f.radius < f.maxRadius && ticks % 12 === 0) f.radius++;
      kept.push(f);
    }
    this.weather.fires = kept;
  }

  // ---------------------------------------------------------------------
  // Earthquakes (uncommon) and tsunamis (rare)

  private startQuake(ticks: number): void {
    const mg = this.mg;
    // Mostly on land, sometimes under the sea.
    const atSea = this.random.nextInt(0, 100) < 30;
    const tile = this.findTile(60, (t) =>
      atSea ? mg.isOcean(t) : mg.isLand(t),
    );
    const radius = this.size(10, 12);
    this.warn("quake", tile, ticks, radius, mg.config().quakeWarningTicks());
  }

  /**
   * Announces a quake or an eruption at `tile` and strikes it `delay` ticks
   * later, so nations can see it coming (move ships and planes away, get
   * ready to rebuild).
   */
  private warn(
    kind: PendingStrike["kind"],
    tile: TileRef,
    ticks: number,
    radius: number,
    delay: number,
    ashTicks = 0,
  ): void {
    const strike: PendingStrike = {
      kind,
      x: this.mg.x(tile),
      y: this.mg.y(tile),
      tick: ticks + Math.max(0, delay),
      radius,
      ashTicks,
    };
    if (delay <= 0) {
      this.strike(strike, ticks);
      return;
    }
    this.pending.push(strike);
    this.announce(
      kind === "quake"
        ? "quake_warning"
        : kind === "meteor"
          ? "meteor_warning"
          : "volcano_warning",
      kind === "quake" ? "uncommon" : kind === "meteor" ? "rare" : "very_rare",
      tile,
      [radius, delay],
    );
  }

  private strikePending(ticks: number): void {
    if (this.pending.length === 0) return;
    const due = this.pending.filter((s) => ticks >= s.tick);
    if (due.length === 0) return;
    this.pending = this.pending.filter((s) => ticks < s.tick);
    for (const s of due) this.strike(s, ticks);
  }

  private strike(s: PendingStrike, ticks: number): void {
    const tile = this.mg.ref(s.x, s.y);
    if (s.kind === "quake") this.quake(tile, ticks, s.radius);
    else if (s.kind === "meteor") this.impact(tile, s.radius);
    else this.erupt(tile, ticks, s.ashTicks, s.radius);
  }

  /** An earthquake at `tile`; at sea it may raise a tsunami. */
  quake(tile: TileRef, ticks: number, radius = this.size(10, 12)): void {
    const mg = this.mg;
    const hit = this.shake(tile, radius);
    this.announce("quake", "uncommon", tile, [radius, hit]);
    if (mg.isWater(tile) && this.random.nextInt(0, 100) < TSUNAMI_CHANCE) {
      this.pendingTsunamis.push({
        x: mg.x(tile),
        y: mg.y(tile),
        tick: ticks + TSUNAMI_DELAY,
      });
      this.announce("tsunami_warning", "rare", tile, [
        this.tsunamiRadius(),
        TSUNAMI_DELAY,
      ]);
    }
  }

  /** Civil defence: the owner researched quake-proof building. */
  private seismic(unit: Unit): boolean {
    return hasTechUpgrade(unit.owner().techLevels(), "seismic");
  }

  /**
   * Damages structures around the epicentre: the closer, the likelier to
   * lose levels or collapse (half as likely for quake-proof nations).
   * Returns how many were hit.
   */
  private shake(center: TileRef, radius: number): number {
    const mg = this.mg;
    let hit = 0;
    for (const { unit, distSquared } of mg.nearbyUnits(
      center,
      radius,
      Structures.types,
    )) {
      if (!unit.isActive() || mg.isWater(unit.tile())) continue;
      let closeness = 100 - Math.floor((100 * distSquared) / (radius * radius));
      if (this.seismic(unit)) closeness = Math.floor(closeness / 2);
      const roll = this.random.nextInt(0, 100);
      if (roll < closeness / 2) {
        unit.delete(true);
        hit++;
      } else if (roll < closeness) {
        unit.decreaseLevel();
        hit++;
      }
    }
    return hit;
  }

  /** A tsunami from a sea quake: wrecks ports and ships near the coasts. */
  tsunami(x: number, y: number): void {
    const mg = this.mg;
    const center = mg.ref(x, y);
    const radius = this.tsunamiRadius();
    const ports = mg
      .nearbyUnits(center, radius, UnitType.Port)
      .filter(({ unit }) => unit.isActive());
    const portTiles = ports.map(({ unit }) => unit.tile());
    for (const { unit, distSquared } of ports) {
      const closeness =
        100 - Math.floor((100 * distSquared) / (radius * radius));
      // Quake-proof harbours only lose a level.
      if (this.seismic(unit)) {
        unit.decreaseLevel();
      } else if (closeness > 30 || this.random.nextInt(0, 100) < 50) {
        unit.delete(true);
      } else {
        unit.decreaseLevel();
      }
    }
    let ships = 0;
    for (const { unit } of mg.nearbyUnits(center, radius, SHIPS)) {
      if (!unit.isActive()) continue;
      const t = unit.tile();
      const docked =
        mg.isShoreline(t) || portTiles.some((p) => mg.manhattanDist(p, t) <= 4);
      if (docked) {
        unit.delete(true);
        ships++;
      }
    }
    this.announce("tsunami", "rare", center, [radius, ports.length + ships]);
  }

  private tsunamiRadius(): number {
    return this.size(15, 8);
  }

  // ---------------------------------------------------------------------
  // Meteors (Moon and Mars)

  /** `count` meteors, each spotted a little before it hits. */
  private startMeteor(ticks: number, count: number): void {
    const mg = this.mg;
    for (let i = 0; i < count; i++) {
      const tile = this.findTile(40, (t) => mg.isLand(t));
      this.warn(
        "meteor",
        tile,
        ticks,
        this.size(6, 40),
        METEOR_WARNING_TICKS + i * 15,
      );
    }
  }

  /**
   * A meteor hits `tile`: everything in the inner half of the blast is
   * destroyed, structures further out may lose levels, whoever owns the
   * spot loses a tenth of their troops and the crater is left empty and
   * scorched for a while.
   * Returns what was hit.
   */
  impact(tile: TileRef, radius: number): number {
    const mg = this.mg;
    const core = Math.max(2, Math.floor(radius / 2));
    let hit = 0;
    for (const { unit, distSquared } of mg.nearbyUnits(
      tile,
      radius,
      ALL_UNIT_TYPES,
    )) {
      if (!unit.isActive() || NOT_DESTROYED.has(unit.type())) continue;
      if (distSquared <= core * core) {
        unit.delete(true);
        hit++;
      } else if (
        Structures.has(unit.type()) &&
        this.random.nextInt(0, 100) < 50
      ) {
        unit.decreaseLevel();
        hit++;
      }
    }
    const owner = mg.owner(tile);
    if (owner.isPlayer()) owner.removeTroops(Math.floor(owner.troops() / 10));
    // The crater: the ground is lost and scorched for a while.
    for (const t of mg.circleSearch(tile, core, (t) => mg.isLand(t))) {
      const o = mg.owner(t);
      if (o.isPlayer()) o.relinquish(t);
      mg.setFallout(t, true);
    }
    this.announce("meteor", "rare", tile, [radius, hit]);
    return hit;
  }

  // ---------------------------------------------------------------------
  // Hurricanes (rare)

  private startHurricane(ticks: number, duration: number): void {
    const mg = this.mg;
    const tile = this.findTile(80, (t) => mg.isOcean(t));
    if (!mg.isWater(tile)) return this.startStorm(ticks, duration);
    this.weather.hurricanes.push({
      id: this.nextId++,
      x: mg.x(tile),
      y: mg.y(tile),
      radius: 6,
      strength: 10,
      peak: Math.min(100, this.power(70) + this.random.nextInt(0, 30)),
      dx: this.random.randElement([-1, 1]),
      dy: this.random.randElement([-1, 0, 1]),
      startTick: ticks,
      endTick: ticks + Math.floor((duration * 3) / 2),
      landfall: false,
    });
    this.announce("hurricane_start", "rare", tile);
  }

  private moveHurricanes(ticks: number): void {
    const mg = this.mg;
    const maxRadius = this.size(12, 10);
    const kept = [];
    for (const h of this.weather.hurricanes) {
      if (ticks >= h.endTick) {
        this.announce("hurricane_end", "rare", mg.ref(h.x, h.y));
        continue;
      }
      // Grows to its peak over the first 40 % of its life, then fades.
      const life = Math.floor(
        (100 * (ticks - h.startTick)) / Math.max(1, h.endTick - h.startTick),
      );
      h.strength =
        life < 40
          ? 10 + Math.floor(((h.peak - 10) * life) / 40)
          : Math.max(5, Math.floor((h.peak * (100 - life)) / 60));
      h.radius = 6 + Math.floor(((maxRadius - 6) * h.strength) / 100);
      if (ticks % HURRICANE_STEP_TICKS === 0) {
        const dx = h.dx;
        const dy = h.dy;
        this.drift(h);
        if (this.random.nextInt(0, 120) === 0) {
          h.dy = this.random.nextInt(-1, 2);
        }
        // A new heading needs a new forecast.
        if (h.dx !== dx || h.dy !== dy) h.warned = false;
      }
      const center = mg.ref(h.x, h.y);
      if (mg.isLand(center) && !h.landfall) {
        h.landfall = true;
        this.announce("hurricane_landfall", "rare", center);
      }
      if (!h.landfall && !h.warned) this.forecast(h);
      if (ticks % EFFECT_TICKS === 0) this.batter(h, center);
      if (mg.isLand(center) && ticks % 25 === 0) this.stormCoast(h, center);
      kept.push(h);
    }
    this.weather.hurricanes = kept;
  }

  /**
   * Follows a hurricane's heading ahead: if it would reach land within the
   * forecast window, announces where and in how long (once per heading).
   */
  private forecast(h: Hurricane): void {
    const mg = this.mg;
    const steps = Math.floor(
      mg.config().hurricaneForecastTicks() / HURRICANE_STEP_TICKS,
    );
    for (let i = 1; i <= steps; i++) {
      const x = h.x + h.dx * i;
      const y = h.y + h.dy * i;
      if (x < 0 || y < 0 || x >= mg.width() || y >= mg.height()) break;
      const t = mg.ref(x, y);
      if (mg.isLand(t)) {
        h.warned = true;
        this.announce("hurricane_warning", "rare", t, [
          h.radius,
          i * HURRICANE_STEP_TICKS,
        ]);
        return;
      }
    }
  }

  /** Pushes and damages the ships and planes caught by a hurricane. */
  private batter(
    h: Mover & { radius: number; strength: number },
    center: TileRef,
  ): void {
    const mg = this.mg;
    for (const { unit } of mg.nearbyUnits(center, h.radius, [
      ...SHIPS,
      ...PLANES,
    ])) {
      if (!unit.isActive()) continue;
      if (PUSHED.has(unit.type())) this.push(unit, h);
      if (unit.hasHealth()) {
        const max = mg.config().unitInfo(unit.type()).maxHealth ?? 1000;
        unit.modifyHealth(-Math.max(1, Math.floor((max * h.strength) / 2500)));
      } else if (this.random.nextInt(0, 100) < Math.floor(h.strength / 20)) {
        unit.delete(true);
      }
    }
  }

  /** Swirls a unit around the eye and along the hurricane's track. */
  private push(unit: Unit, h: Mover): void {
    const mg = this.mg;
    const ux = mg.x(unit.tile());
    const uy = mg.y(unit.tile());
    // Counter-clockwise swirl plus the hurricane's own drift.
    const sx = Math.max(-1, Math.min(1, Math.sign(h.y - uy) + h.dx));
    const sy = Math.max(-1, Math.min(1, Math.sign(ux - h.x) + h.dy));
    const nx = Math.min(mg.width() - 1, Math.max(0, ux + sx));
    const ny = Math.min(mg.height() - 1, Math.max(0, uy + sy));
    const next = mg.ref(nx, ny);
    const flies =
      unit.type() === UnitType.Fighter || unit.type() === UnitType.CargoPlane;
    if (next !== unit.tile() && (flies || mg.isWater(next))) {
      unit.move(next);
    }
  }

  /** On land: coastal cities and structures lose levels or collapse. */
  private stormCoast(
    h: { radius: number; strength: number },
    center: TileRef,
  ): void {
    const mg = this.mg;
    for (const { unit } of mg.nearbyUnits(center, h.radius, Structures.types)) {
      if (!unit.isActive() || !this.nearCoast(unit.tile())) continue;
      const chance = Math.floor(h.strength / (this.seismic(unit) ? 6 : 3));
      if (this.random.nextInt(0, 100) < chance) {
        unit.decreaseLevel();
      }
    }
  }

  private nearCoast(tile: TileRef): boolean {
    const mg = this.mg;
    const x = mg.x(tile);
    const y = mg.y(tile);
    for (let dy = -6; dy <= 6; dy += 2) {
      for (let dx = -6; dx <= 6; dx += 2) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= mg.width() || ny >= mg.height()) {
          continue;
        }
        if (mg.isWater(mg.ref(nx, ny))) return true;
      }
    }
    return false;
  }

  // ---------------------------------------------------------------------
  // Volcanoes (very rare)

  private startVolcano(ticks: number, duration: number): void {
    const mg = this.mg;
    const tile = this.findTile(
      400,
      (t) => mg.terrainType(t) === TerrainType.Mountain,
    );
    if (mg.terrainType(tile) !== TerrainType.Mountain) {
      // A map without mountains gets a quake instead.
      return this.startQuake(ticks);
    }
    this.warn(
      "volcano",
      tile,
      ticks,
      this.size(5, 30),
      mg.config().volcanoWarningTicks(),
      duration * 2,
    );
  }

  /** Destroys everything around the crater and raises the ash cloud. */
  erupt(
    tile: TileRef,
    ticks: number,
    ashTicks: number,
    blast = this.size(5, 30),
  ): void {
    const mg = this.mg;
    const ashRadius = this.size(15, 8);
    for (const { unit } of mg.nearbyUnits(tile, blast, ALL_UNIT_TYPES)) {
      if (unit.isActive() && !NOT_DESTROYED.has(unit.type())) {
        unit.delete(true);
      }
    }
    // Lava: the land around the crater is lost and scorched for a while.
    for (const t of mg.circleSearch(tile, blast, (t) => mg.isLand(t))) {
      const owner = mg.owner(t);
      if (owner.isPlayer()) owner.relinquish(t);
      mg.setFallout(t, true);
    }
    this.weather.ash.push({
      id: this.nextId++,
      x: mg.x(tile),
      y: mg.y(tile),
      radius: ashRadius,
      endTick: ticks + ashTicks,
    });
    this.announce("volcano", "very_rare", tile, [blast, ashRadius]);
  }

  /** Planes caught in an ash cloud go down. */
  private ashCloud(ticks: number): void {
    const mg = this.mg;
    const kept = [];
    for (const a of this.weather.ash) {
      if (ticks >= a.endTick) {
        this.announce("ash_end", "very_rare", mg.ref(a.x, a.y));
        continue;
      }
      if (ticks % EFFECT_TICKS === 0) {
        for (const { unit } of mg.nearbyUnits(
          mg.ref(a.x, a.y),
          a.radius,
          PLANES,
        )) {
          if (unit.isActive()) unit.delete(true);
        }
      }
      kept.push(a);
    }
    this.weather.ash = kept;
  }

  // ---------------------------------------------------------------------
  // Economic crises (common)

  private startCrisis(ticks: number, duration: number): void {
    const candidates = this.mg
      .players()
      .filter(
        (p) =>
          p.isAlive() &&
          p.type() !== PlayerType.Bot &&
          !p.isAlien() &&
          !this.weather.inCrisis(p.smallID()),
      );
    if (candidates.length === 0) return;
    // Crises hit the strongest nations (the top third by territory), so
    // they slow the leaders down instead of sinking whoever is behind.
    candidates.sort(
      (a, b) =>
        b.numTilesOwned() - a.numTilesOwned() || a.smallID() - b.smallID(),
    );
    const pool = candidates.slice(0, Math.ceil(candidates.length / 3));
    const count = Math.min(pool.length, this.random.nextInt(1, 3));
    const hit: Player[] = [];
    for (let i = 0; i < count; i++) {
      const p = pool.splice(this.random.nextInt(0, pool.length), 1)[0];
      hit.push(p);
      this.weather.crises.push({
        player: p.smallID(),
        endTick: ticks + duration,
      });
    }
    const percent = String(100 - this.mg.config().crisisIncomePercent());
    for (const p of hit) {
      frenteEvent(this.mg, "crisis_start", p, null, null, percent);
    }
  }

  private endCrises(ticks: number): void {
    const kept = [];
    for (const c of this.weather.crises) {
      if (ticks < c.endTick) {
        kept.push(c);
        continue;
      }
      const p = this.mg.playerBySmallID(c.player);
      if (p.isPlayer()) frenteEvent(this.mg, "crisis_end", p);
    }
    this.weather.crises = kept;
  }

  // ---------------------------------------------------------------------

  private sendWeather(ticks: number): void {
    const w = this.weather;
    const hasWeather =
      w.storms.length > 0 ||
      w.fires.length > 0 ||
      w.hurricanes.length > 0 ||
      w.ash.length > 0 ||
      w.crises.length > 0;
    if (
      (hasWeather && ticks % WEATHER_UPDATE_TICKS === 0) ||
      hasWeather !== this.hadWeather
    ) {
      const circle = (c: {
        id: number;
        x: number;
        y: number;
        radius: number;
      }) => ({ id: c.id, x: c.x, y: c.y, radius: c.radius });
      this.mg.addUpdate({
        type: GameUpdateType.FrenteWeather,
        storms: w.storms.map(circle),
        fires: w.fires.map(circle),
        hurricanes: w.hurricanes.map((h) => ({
          ...circle(h),
          strength: h.strength,
        })),
        ash: w.ash.map(circle),
        crisis: w.crises.map((c) => c.player),
      });
    }
    this.hadWeather = hasWeather;
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    const initialized = this.mg !== undefined;
    const weather = initialized ? this.weather : null;
    return RandomEventsExecutionSnapshot.write({
      active: this.active,
      seed: this.seed,
      initialized,
      random: initialized ? this.random.getState() : [0, 0, 0, 0],
      nextEventTick: this.nextEventTick,
      nextId: this.nextId,
      hadWeather: this.hadWeather,
      pendingTsunami: null,
      pendingTsunamis: this.pendingTsunamis.map((t) => ({ ...t })),
      pending: this.pending.map((s) => ({ ...s })),
      storms: weather?.storms.map((s) => ({ ...s })) ?? [],
      fires: weather?.fires.map((s) => ({ ...s })) ?? [],
      hurricanes: weather?.hurricanes.map((s) => ({ ...s })) ?? [],
      ash: weather?.ash.map((s) => ({ ...s })) ?? [],
      crises: weather?.crises.map((c) => ({ ...c })) ?? [],
    });
  }

  restoreSnapshot(s: RandomEventsState, r: SnapshotReader): void {
    this.active = s.active;
    this.seed = s.seed ?? 0;
    this.nextEventTick = s.nextEventTick;
    this.nextId = s.nextId;
    this.hadWeather = s.hadWeather;
    // Older snapshots held a single pending tsunami.
    this.pendingTsunamis = [
      ...(s.pendingTsunami ? [s.pendingTsunami] : []),
      ...(s.pendingTsunamis ?? []),
    ].map((t) => ({ ...t }));
    this.pending = (s.pending ?? []).map((x) => ({ ...x }));
    if (s.initialized) {
      const mg = r.game;
      this.mg = mg;
      this.random = r.random(s.random);
      this.weather = makeWeather(mg);
      this.weather.storms = s.storms.map((x) => ({ ...x }));
      this.weather.fires = s.fires.map((x) => ({ ...x }));
      this.weather.hurricanes = s.hurricanes.map((x) => ({ ...x }));
      this.weather.ash = s.ash.map((x) => ({ ...x }));
      this.weather.crises = s.crises.map((x) => ({ ...x }));
      mg.setFrenteWeather(this.weather);
    }
  }
}

const ALL_UNIT_TYPES = Object.values(UnitType) as UnitType[];

function makeWeather(mg: Game): FrenteWeather {
  const weather = new FrenteWeather(
    (t) => mg.x(t),
    (t) => mg.y(t),
    (t) => mg.terrainType(t),
    (t) => mg.isLand(t),
  );
  // On Mars the storms are dust storms, which also slow the conquest.
  weather.dustStorms = mg.config().planet().planet === "mars";
  return weather;
}

const Circle = {
  id: zInt(),
  x: zInt(),
  y: zInt(),
  radius: zInt(),
};

const RandomEventsStateSchema = z.object({
  active: z.boolean(),
  // Only read before init (once initialized, `random` carries the state).
  seed: zInt().optional(),
  initialized: z.boolean(),
  random: zRandom(),
  nextEventTick: zInt(),
  nextId: zInt(),
  hadWeather: z.boolean(),
  /** Older snapshots only (one pending tsunami); now always null. */
  pendingTsunami: z.object({ x: zInt(), y: zInt(), tick: zInt() }).nullable(),
  pendingTsunamis: z
    .array(z.object({ x: zInt(), y: zInt(), tick: zInt() }))
    .optional(),
  pending: z
    .array(
      z.object({
        kind: z.enum(["quake", "volcano", "meteor"]),
        x: zInt(),
        y: zInt(),
        tick: zInt(),
        radius: zInt(),
        ashTicks: zInt(),
      }),
    )
    .optional(),
  storms: z.array(
    z.object({ ...Circle, dx: zInt(), dy: zInt(), endTick: zInt() }),
  ),
  fires: z.array(z.object({ ...Circle, maxRadius: zInt(), endTick: zInt() })),
  hurricanes: z.array(
    z.object({
      ...Circle,
      strength: zInt(),
      peak: zInt(),
      dx: zInt(),
      dy: zInt(),
      startTick: zInt(),
      endTick: zInt(),
      landfall: z.boolean(),
      warned: z.boolean().optional(),
    }),
  ),
  ash: z.array(z.object({ ...Circle, endTick: zInt() })),
  crises: z.array(z.object({ player: zInt(), endTick: zInt() })),
});
type RandomEventsState = z.infer<typeof RandomEventsStateSchema>;

export const RandomEventsExecutionSnapshot = execSnapshotType({
  name: "RandomEvents",
  version: 1,
  schema: RandomEventsStateSchema,
  cls: () => RandomEventsExecution,
});
