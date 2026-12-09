import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import {
  zInt,
  zRandom,
  zRef,
} from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import { CargoPlaneExecution } from "./CargoPlaneExecution";

/** Own airports closer than this aren't worth a domestic flight. */
const MIN_DOMESTIC_DISTANCE = 60;

/**
 * Frente Orbital — Aeropuerto.
 *
 * Works like a port: every so often it sends a cargo plane to another
 * airport (preferably a trading partner's); both owners earn gold when the
 * plane lands. Higher levels send planes more often.
 */
export class AirportExecution implements Execution {
  private active = true;
  private mg: Game;
  private random: PseudoRandom;
  private lastDeparture = 0;

  constructor(private airport: Unit) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
    this.random = new PseudoRandom(ticks + this.airport.id());
    this.lastDeparture = ticks;
  }

  tick(ticks: number): void {
    if (!this.airport.isActive()) {
      this.active = false;
      return;
    }
    if (this.airport.isUnderConstruction()) {
      return;
    }
    const interval = Math.max(
      30,
      Math.floor(
        this.mg.config().cargoPlaneInterval() /
          Math.max(1, this.airport.level()),
      ),
    );
    if (ticks - this.lastDeparture < interval) {
      return;
    }
    this.lastDeparture = ticks;
    // Frente Orbital: grounded under a volcano's ash cloud.
    if (this.mg.frenteWeather()?.inAsh(this.airport.tile())) return;
    const dest = this.pickDestination();
    if (dest !== null) {
      this.mg.addExecution(new CargoPlaneExecution(this.airport, dest));
    }
  }

  private pickDestination(): Unit | null {
    const owner = this.airport.owner();
    const ready = (a: Unit) => a.isActive() && !a.isUnderConstruction();
    let pool = this.mg
      .players()
      .filter((p) => p !== owner && p.canTrade(owner))
      .flatMap((p) => p.units(UnitType.Airport))
      .filter(ready);
    if (pool.length === 0) {
      pool = owner
        .units(UnitType.Airport)
        .filter(
          (a) =>
            a !== this.airport &&
            ready(a) &&
            this.mg.manhattanDist(a.tile(), this.airport.tile()) >=
              MIN_DOMESTIC_DISTANCE,
        );
    }
    if (pool.length === 0) {
      return null;
    }
    let total = 0;
    for (const a of pool) total += a.level();
    let roll = this.random.nextInt(0, total);
    for (const a of pool) {
      if (roll < a.level()) return a;
      roll -= a.level();
    }
    return pool[pool.length - 1];
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return AirportExecutionSnapshot.write({
      active: this.active,
      airport: w.unit(this.airport),
      init:
        this.mg === undefined
          ? null
          : {
              random: w.random(this.random),
              lastDeparture: this.lastDeparture,
            },
    });
  }

  restoreSnapshot(s: AirportState, r: SnapshotReader): void {
    this.active = s.active;
    this.airport = r.unit(s.airport);
    if (s.init !== null) {
      this.mg = r.game;
      this.random = r.random(s.init.random);
      this.lastDeparture = s.init.lastDeparture;
    }
  }
}

const AirportStateSchema = z.object({
  active: z.boolean(),
  airport: zRef(),
  // Set by init.
  init: z.object({ random: zRandom(), lastDeparture: zInt() }).nullable(),
});
type AirportState = z.infer<typeof AirportStateSchema>;

export const AirportExecutionSnapshot = execSnapshotType({
  name: "Airport",
  version: 1,
  schema: AirportStateSchema,
  cls: () => AirportExecution,
});
