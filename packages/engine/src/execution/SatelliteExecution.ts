import { TileRef } from "@openfront/engine-api/game/GameMap";
import { MessageType, UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  zInt,
  zPlayerRef,
  zRef,
  zTile,
} from "@openfront/engine-lib/snapshot/SnapshotType";
import { z } from "zod";
import { Execution, Game, Player, Unit } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import { spawnBlastFx } from "./StrikeUtil";

/** Tiles a satellite moves along its ground track per tick. */
const ORBIT_SPEED = 2;
/** Ground-track waves per lap around the map. */
const ORBIT_WAVES = 2;
/** Ticks the rocket takes to climb from the pad to orbit. */
const LAUNCH_TICKS = 30;
/** Tiles the rocket climbs (up the map) before entering orbit. */
const LAUNCH_HEIGHT = 45;

/**
 * Sine-like wave built from parabolas (only exact arithmetic, so it is
 * identical on every client). p in [0, 1) → value in [-1, 1].
 */
function wave(p: number): number {
  if (p < 0.5) return 16 * p * (0.5 - p);
  return -16 * (p - 0.5) * (1 - p);
}

/**
 * Frente Orbital — Satélite.
 *
 * Launched from a space port: first a rocket climbs from the pad (while the
 * satellite's targetTile marks the top of the climb, the client draws a
 * rocket with an exhaust trail), then it orbits the planet forever (drawn as a ground
 * track that wraps around the map) and earns its owner gold every tick.
 */
export class SatelliteExecution implements Execution {
  private active = true;
  private mg: Game;
  private satellite: Unit | null = null;
  private startTick = 0;
  private origin: TileRef = 0;

  constructor(
    private player: Player,
    private tile: TileRef,
  ) {}

  init(mg: Game, ticks: number): void {
    this.mg = mg;
  }

  tick(ticks: number): void {
    if (this.satellite === null) {
      const spawn = this.player.canBuild(UnitType.Satellite, this.tile);
      if (spawn === false) {
        this.active = false;
        return;
      }
      const mg = this.mg;
      const apexY = Math.max(2, mg.y(spawn) - LAUNCH_HEIGHT);
      this.satellite = this.player.buildUnit(UnitType.Satellite, spawn, {
        targetTile: mg.ref(mg.x(spawn), apexY),
      });
      this.startTick = ticks;
      this.origin = spawn;
      spawnBlastFx(mg, this.player, [spawn], 2, ticks + spawn);
      this.mg.displayMessage(
        "events_display.satellite_launched",
        MessageType.UNIT_DESTROYED,
        null,
        undefined,
        { name: this.player.displayName() },
        undefined,
        this.player.id(),
      );
      return;
    }

    const sat = this.satellite;
    if (!sat.isActive()) {
      this.active = false;
      return;
    }
    if (!this.player.isAlive() || sat.owner() !== this.player) {
      sat.delete(false);
      this.active = false;
      return;
    }

    const apex = sat.targetTile();
    if (apex !== undefined) {
      this.climb(ticks, apex);
      return;
    }

    this.orbit(ticks);

    const config = this.mg.config();
    this.player.addGold(BigInt(config.satelliteGoldPerTick()));
  }

  private climb(ticks: number, apex: TileRef): void {
    const mg = this.mg;
    const sat = this.satellite!;
    const t = ticks - this.startTick;
    if (t >= LAUNCH_TICKS) {
      sat.move(apex);
      sat.setTargetTile(undefined);
      sat.touch();
      this.origin = apex;
      this.startTick = ticks;
      return;
    }
    const padY = mg.y(this.origin);
    const height = padY - mg.y(apex);
    // Accelerating climb: height grows with t² (exact integer math).
    const y =
      padY - Math.floor((height * t * t) / (LAUNCH_TICKS * LAUNCH_TICKS));
    const next = mg.ref(mg.x(this.origin), y);
    if (next !== sat.tile()) sat.move(next);
  }

  private orbit(ticks: number): void {
    const mg = this.mg;
    const w = mg.width();
    const h = mg.height();
    const t = ticks - this.startTick;
    const x0 = mg.x(this.origin);
    const y0 = mg.y(this.origin);
    const travelled = t * ORBIT_SPEED;
    const x = (x0 + travelled) % w;
    const p = ((travelled % w) / w) * ORBIT_WAVES;
    const amp = Math.floor(h * 0.3);
    let y = Math.round(y0 + amp * wave(p - Math.floor(p)));
    y = Math.max(1, Math.min(h - 2, y));
    this.satellite!.move(mg.ref(x, y));
  }

  owner(): Player {
    return this.player;
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  snapshot(w: SnapshotWriter): ExecRecord {
    return SatelliteExecutionSnapshot.write({
      active: this.active,
      initialized: this.mg !== undefined,
      player: w.player(this.player),
      tile: this.tile,
      satellite: w.unitOrNull(this.satellite),
      startTick: this.startTick,
      origin: this.origin,
    });
  }

  restoreSnapshot(s: SatelliteState, r: SnapshotReader): void {
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.player = r.player(s.player);
    this.tile = s.tile;
    this.satellite = r.unitOrNull(s.satellite);
    this.startTick = s.startTick;
    this.origin = s.origin;
  }
}

const SatelliteStateSchema = z.object({
  active: z.boolean(),
  initialized: z.boolean(),
  player: zPlayerRef(),
  tile: zTile(),
  satellite: zRef().nullable(),
  startTick: zInt(),
  origin: zTile(),
});
type SatelliteState = z.infer<typeof SatelliteStateSchema>;

export const SatelliteExecutionSnapshot = execSnapshotType({
  name: "Satellite",
  version: 1,
  schema: SatelliteStateSchema,
  cls: () => SatelliteExecution,
});
