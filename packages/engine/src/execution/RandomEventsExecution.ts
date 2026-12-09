import { PlayerType } from "@openfront/engine-api/game/GameTypes";
import { GameUpdateType } from "@openfront/engine-api/game/GameUpdates";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { zInt, zRandom } from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { FrenteWeather } from "../game/FrenteWeather";
import { Execution, Game, Player } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import { frenteEvent } from "./StrikeUtil";

/** A storm drifts one tile every this many ticks. */
const STORM_STEP_TICKS = 4;
/** The client hears about the weather this often while there is some. */
const WEATHER_UPDATE_TICKS = 5;

/**
 * Frente Orbital — random events, announced in the battle feed:
 *  - storms appear somewhere at sea, drift across the map and slow every
 *    ship and plane inside them to half speed;
 *  - economic crises cut the income of one to three nations for a while.
 *
 * How often and for how long comes from the lobby settings
 * (Config.randomEvents). Deterministic: one seeded PRNG, integer state.
 */
export class RandomEventsExecution implements Execution {
  private active = true;
  private mg: Game;
  private weather: FrenteWeather;
  private random: PseudoRandom;
  private nextEventTick = -1;
  private nextStormId = 1;
  private hadWeather = false;

  init(mg: Game, ticks: number): void {
    this.mg = mg;
    this.weather = new FrenteWeather(
      (t) => mg.x(t),
      (t) => mg.y(t),
    );
    mg.setFrenteWeather(this.weather);
    this.random = new PseudoRandom(mg.width() * 7919 + mg.height());
    if (!mg.config().randomEvents().enabled) this.active = false;
  }

  tick(ticks: number): void {
    const events = this.mg.config().randomEvents();
    if (this.nextEventTick < 0) {
      this.nextEventTick = ticks + this.gap(events.everyTicks);
    }
    if (ticks >= this.nextEventTick) {
      this.nextEventTick = ticks + this.gap(events.everyTicks);
      if (this.random.nextInt(0, 100) < 60) {
        this.startStorm(ticks, events.stormTicks);
      } else {
        this.startCrisis(ticks, events.crisisTicks);
      }
    }
    this.moveStorms(ticks);
    this.endCrises(ticks);

    const hasWeather =
      this.weather.storms.length > 0 || this.weather.crises.length > 0;
    if (
      (hasWeather && ticks % WEATHER_UPDATE_TICKS === 0) ||
      hasWeather !== this.hadWeather
    ) {
      this.mg.addUpdate({
        type: GameUpdateType.FrenteWeather,
        storms: this.weather.storms.map((s) => ({
          id: s.id,
          x: s.x,
          y: s.y,
          radius: s.radius,
        })),
        crisis: this.weather.crises.map((c) => c.player),
      });
    }
    this.hadWeather = hasWeather;
  }

  /** The average gap, give or take a third. */
  private gap(every: number): number {
    const spread = Math.floor(every / 3);
    return every - spread + this.random.nextInt(0, spread * 2 + 1);
  }

  private startStorm(ticks: number, duration: number): void {
    const mg = this.mg;
    // Storms are born at sea when there is any (that is where ships are).
    let x = 0;
    let y = 0;
    for (let i = 0; i < 40; i++) {
      x = this.random.nextInt(0, mg.width());
      y = this.random.nextInt(0, mg.height());
      if (mg.isWater(mg.ref(x, y))) break;
    }
    const size = Math.min(mg.width(), mg.height());
    const radius = Math.max(
      12,
      Math.floor(size / 14) + this.random.nextInt(0, 20),
    );
    const dirs = [-1, 1];
    const storm = {
      id: this.nextStormId++,
      x,
      y,
      radius,
      dx: this.random.randElement(dirs),
      dy: this.random.nextInt(-1, 2),
      endTick: ticks + duration,
    };
    this.weather.storms.push(storm);
    frenteEvent(mg, "storm_start", null, null, mg.ref(x, y));
  }

  private moveStorms(ticks: number): void {
    const mg = this.mg;
    const kept = [];
    for (const s of this.weather.storms) {
      if (ticks >= s.endTick) {
        frenteEvent(mg, "storm_end", null, null, mg.ref(s.x, s.y));
        continue;
      }
      if (ticks % STORM_STEP_TICKS === 0) {
        s.x += s.dx;
        s.y += s.dy;
        // Bounce off the edges of the map.
        if (s.x <= 0 || s.x >= mg.width() - 1) s.dx = -s.dx;
        if (s.y <= 0 || s.y >= mg.height() - 1) s.dy = -s.dy;
        s.x = Math.min(mg.width() - 1, Math.max(0, s.x));
        s.y = Math.min(mg.height() - 1, Math.max(0, s.y));
        // Now and then the wind turns.
        if (this.random.nextInt(0, 150) === 0) {
          s.dy = this.random.nextInt(-1, 2);
        }
      }
      kept.push(s);
    }
    this.weather.storms = kept;
  }

  private startCrisis(ticks: number, duration: number): void {
    const candidates = this.mg
      .players()
      .filter(
        (p) =>
          p.isAlive() &&
          p.type() !== PlayerType.Bot &&
          !this.weather.inCrisis(p.smallID()),
      );
    if (candidates.length === 0) return;
    const count = Math.min(candidates.length, this.random.nextInt(1, 4));
    const hit: Player[] = [];
    for (let i = 0; i < count; i++) {
      const p = candidates.splice(
        this.random.nextInt(0, candidates.length),
        1,
      )[0];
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

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    const initialized = this.mg !== undefined;
    return RandomEventsExecutionSnapshot.write({
      active: this.active,
      initialized,
      random: initialized ? this.random.getState() : [0, 0, 0, 0],
      nextEventTick: this.nextEventTick,
      nextStormId: this.nextStormId,
      hadWeather: this.hadWeather,
      storms: initialized ? this.weather.storms.map((s) => ({ ...s })) : [],
      crises: initialized ? this.weather.crises.map((c) => ({ ...c })) : [],
    });
  }

  restoreSnapshot(s: RandomEventsState, r: SnapshotReader): void {
    this.active = s.active;
    this.nextEventTick = s.nextEventTick;
    this.nextStormId = s.nextStormId;
    this.hadWeather = s.hadWeather;
    if (s.initialized) {
      const mg = r.game;
      this.mg = mg;
      this.random = r.random(s.random);
      this.weather = new FrenteWeather(
        (t) => mg.x(t),
        (t) => mg.y(t),
      );
      this.weather.storms = s.storms.map((x) => ({ ...x }));
      this.weather.crises = s.crises.map((x) => ({ ...x }));
      mg.setFrenteWeather(this.weather);
    }
  }
}

const RandomEventsStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  random: zRandom(),
  nextEventTick: zInt(),
  nextStormId: zInt(),
  hadWeather: z.boolean(),
  storms: z.array(
    z.object({
      id: zInt(),
      x: zInt(),
      y: zInt(),
      radius: zInt(),
      dx: zInt(),
      dy: zInt(),
      endTick: zInt(),
    }),
  ),
  crises: z.array(z.object({ player: zInt(), endTick: zInt() })),
});
type RandomEventsState = z.infer<typeof RandomEventsStateSchema>;

export const RandomEventsExecutionSnapshot = execSnapshotType({
  name: "RandomEvents",
  version: 1,
  schema: RandomEventsStateSchema,
  cls: () => RandomEventsExecution,
});
