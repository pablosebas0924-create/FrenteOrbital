import {
  MessageType,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { GameUpdateType } from "@openfront/engine-api/game/GameUpdates";
import { EventBus } from "@openfront/shared/EventBus";
import { Controller } from "../Controller";
import { isWarning, warningHitsMe } from "../FrenteWarnings";
import { frenteFx } from "../render/FrenteFx";
import { PlaySoundEffectEvent, SoundEffect } from "../sound/Sounds";
import { SendSpawnIntentEvent } from "../Transport";
import { GameView, UnitView } from "../view";

// A MIRV rains hundreds of warheads over a few seconds; playing a boom per
// warhead churns the audio pipeline. Play at most one warhead boom per interval.
const MIRV_HIT_SOUND_INTERVAL_TICKS = 5;

// Several nukes can be announced inbound on the same tick (multiple silos,
// multiple attackers); don't stack the alarm and evict other cues.
const NUKE_WARNING_SOUND_INTERVAL_TICKS = 10;

// A new factory stations every owned City/Port/Factory within range on the
// same tick (FactoryExecution.createStation); play the cue once, not N times.
const TRAIN_STATION_SOUND_INTERVAL_TICKS = 10;

// hadTrainStation is keyed by unit id and normally cleared when the unit goes
// inactive, but one that leaves view without ever delivering that update would
// sit there for the rest of the session. Sweep it occasionally instead. 100
// ticks is ten seconds or so: far more often than the leak could matter, and
// rare enough that the scan costs nothing.
const TRAIN_STATION_SWEEP_INTERVAL_TICKS = 100;

// Structures a train station can be attached to (see TrainStationExecution).
const STATION_CAPABLE_TYPES = new Set<UnitType>([
  UnitType.City,
  UnitType.Factory,
  UnitType.Port,
]);

/**
 * Frente Orbital: launches this close together count as a barrage — one
 * longer, more intense alarm instead of a siren each.
 */
const BARRAGE_WINDOW_TICKS = 25;
const BARRAGE_LAUNCHES = 3;
/** After a barrage alarm, single sirens stay quiet this long. */
const BARRAGE_QUIET_TICKS = 70;

/** Explosion cues with their random variants. */
const VARIANTS: Partial<Record<SoundEffect, SoundEffect[]>> = {
  "atom-hit": ["atom-hit", "atom-hit-2", "atom-hit-3"],
  "hydrogen-hit": ["hydrogen-hit", "hydrogen-hit-2", "hydrogen-hit-3"],
  "mirv-hit": ["mirv-hit", "mirv-hit-2", "mirv-hit-3"],
};

/** Sounds of the Frente Orbital feed events (natural phenomena, shields…). */
const EVENT_SOUNDS: Partial<Record<string, SoundEffect>> = {
  storm_start: "storm-thunder",
  fire_start: "fire-crackle",
  quake: "quake-rumble",
  tsunami: "tsunami-wave",
  hurricane_start: "hurricane-wind",
  hurricane_landfall: "hurricane-wind",
  volcano: "volcano-erupt",
  meteor: "volcano-erupt",
  debt_catastrophe: "volcano-erupt",
  shield_up: "shield-up",
  shield_deflect: "shield-deflect",
  shield_stop: "shield-stop",
  shield_fail: "shield-fail",
};

const NUKE_INBOUND_MESSAGES = new Set<MessageType>([
  MessageType.NUKE_INBOUND,
  MessageType.HYDROGEN_BOMB_INBOUND,
  MessageType.MIRV_INBOUND,
]);

export class SoundEffectController implements Controller {
  private lastMirvHitSoundTick = -Infinity;
  private lastNukeWarningSoundTick = -Infinity;
  private lastTrainStationSoundTick = -Infinity;
  // A train station is a flag on an existing structure, not a unit — play the
  // build sound on the false→true edge only, so structures that already have
  // one when first seen (e.g. joining mid-game) stay silent.
  private hadTrainStation = new Map<number, boolean>();
  private lastTrainStationSweepTick = -Infinity;
  /** Frente Orbital: railgun slugs still charging, by id → tile on the gun. */
  private chargingShots = new Map<number, number>();
  /** Frente Orbital: ticks of recent launches, and the last barrage alarm. */
  private recentLaunches: number[] = [];
  private lastBarrageTick = -Infinity;
  /** Own submarines that were surfaced last tick. */
  private surfacedSubs = new Map<number, boolean>();

  constructor(
    private readonly game: GameView,
    private readonly eventBus: EventBus,
  ) {}

  init(): void {
    // On the intent, not the sim confirmation: the cue answers the player's
    // click, and re-placing the spawn should sound every time.
    this.eventBus.on(SendSpawnIntentEvent, this.onSpawnIntent);
  }

  private onSpawnIntent = (): void => {
    // Spectators can click unowned land too, but their intent is dropped
    // server-side — no false confirmation cue.
    if (this.game.myPlayer() === null) return;
    this.emit("spawn");
  };

  tick(): void {
    const updates = this.game.updatesSinceLastTick();
    if (!updates) return;

    this.pruneTrainStations();

    for (const u of updates[GameUpdateType.Unit] ?? []) {
      const unit = this.game.unit(u.id);
      if (unit === undefined) continue;
      this.handleUnit(unit);
    }

    if ((updates[GameUpdateType.SpawnPhaseEnd] ?? []).length > 0) {
      this.emit("game-start");
    }

    // Frente Orbital: natural phenomena, shields, aliens.
    for (const e of updates[GameUpdateType.FrenteEvent] ?? []) {
      if (e.kind === "alien_incoming") {
        this.emit("alien-alarm");
        continue;
      }
      if (e.kind === "alien_bounty") {
        if (e.player === this.game.myPlayer()?.smallID()) this.emit("ka-ching");
        continue;
      }
      if (
        e.kind === "debt_warning" ||
        e.kind === "debt_unstable" ||
        e.kind === "debt_unrest"
      ) {
        if (e.player === this.game.myPlayer()?.smallID()) this.emit("message");
        continue;
      }
      // A phenomenon about to hit your land: a short alert.
      if (isWarning(e)) {
        if (warningHitsMe(this.game, e)) this.emit("message");
        continue;
      }
      // On Mars a storm is dust and wind, no thunder.
      const sound =
        e.kind === "storm_start" &&
        this.game.config().planet().planet === "mars"
          ? "hurricane-wind"
          : EVENT_SOUNDS[e.kind];
      if (sound === undefined) continue;
      // A raised shield is only worth a sound when it is yours or in view.
      const floor = e.kind === "shield_up" ? 0 : 0.35;
      const mine =
        e.kind === "shield_up" && e.player === this.game.myPlayer()?.smallID();
      this.emit(
        sound,
        mine ? 1 : Math.max(floor, e.tile === null ? 1 : this.gainAt(e.tile)),
      );
    }

    const myPlayer = this.game.myPlayer();
    if (myPlayer === null) return;
    for (const c of updates[GameUpdateType.ConquestEvent] ?? []) {
      if (c.conquerorId === myPlayer.id()) {
        // Battle cue for conquering a real player; the ka-ching payout
        // stays for bots and nations.
        const conquered = this.game.player(c.conqueredId);
        this.emit(
          conquered.type() === PlayerType.Human ? "conquered" : "ka-ching",
        );
      }
    }

    for (const u of updates[GameUpdateType.UnitIncoming] ?? []) {
      if (u.playerID !== myPlayer.smallID()) continue;
      if (!NUKE_INBOUND_MESSAGES.has(u.messageType)) continue;
      const tick = this.game.ticks();
      if (
        tick - this.lastNukeWarningSoundTick <
        NUKE_WARNING_SOUND_INTERVAL_TICKS
      ) {
        continue;
      }
      this.lastNukeWarningSoundTick = tick;
      this.emit("nuke-warning");
    }
  }

  private handleUnit(unit: UnitView): void {
    if (unit.isActive() && unit.createdAt() === this.game.ticks()) {
      this.onCreated(unit);
    }
    if (unit.type() === UnitType.Submarine) this.onSubmarine(unit);
    if (STATION_CAPABLE_TYPES.has(unit.type())) {
      this.handleTrainStation(unit);
    }
    switch (unit.type()) {
      case UnitType.AtomBomb:
        this.onNukeDetonation(unit, "atom-hit");
        break;
      case UnitType.MIRVWarhead:
        this.onMirvWarheadDetonation(unit);
        break;
      case UnitType.HydrogenBomb:
        this.onNukeDetonation(unit, "hydrogen-hit");
        break;
      case UnitType.RailgunShot:
        this.onRailgunShot(unit);
        break;
    }
  }

  /**
   * Frente Orbital: a civil-defence siren whenever anyone launches a nuke or
   * fires the railgun — a different one per weapon (atom: short and mild;
   * hydrogen: long and deep; MIRV: the most urgent; railgun: electronic).
   * Shares the inbound warning's throttle so alarms don't stack.
   */
  private nuclearAlarm(
    siren: "siren-atom" | "siren-hydrogen" | "siren-mirv" | "siren-railgun",
  ): void {
    const tick = this.game.ticks();
    // Several launches close together: one barrage alarm instead.
    this.recentLaunches = this.recentLaunches.filter(
      (t) => tick - t < BARRAGE_WINDOW_TICKS,
    );
    this.recentLaunches.push(tick);
    if (tick - this.lastBarrageTick < BARRAGE_QUIET_TICKS) return;
    if (this.recentLaunches.length >= BARRAGE_LAUNCHES) {
      this.lastBarrageTick = tick;
      this.lastNukeWarningSoundTick = tick;
      this.emit("siren-mass");
      return;
    }
    if (
      tick - this.lastNukeWarningSoundTick <
      NUKE_WARNING_SOUND_INTERVAL_TICKS
    ) {
      return;
    }
    this.lastNukeWarningSoundTick = tick;
    this.emit(siren);
  }

  /** Charge hum while on the gun, crack when it leaves, blast when it lands. */
  private onRailgunShot(unit: UnitView): void {
    const id = unit.id();
    if (!unit.isActive()) {
      this.chargingShots.delete(id);
      this.onNukeDetonation(unit, "railgun-impact");
      return;
    }
    const gunTile = this.chargingShots.get(id);
    if (gunTile !== undefined && unit.tile() !== gunTile) {
      this.chargingShots.delete(id);
      this.emit("railgun-shot");
    }
  }

  /** Your submarine dives: a sonar ping and bubbles. */
  private onSubmarine(unit: UnitView): void {
    if (unit.owner() !== this.game.myPlayer()) return;
    if (!unit.isActive()) {
      this.surfacedSubs.delete(unit.id());
      return;
    }
    const was = this.surfacedSubs.get(unit.id());
    const now = unit.reachedTarget();
    if (was === true && !now) this.emit("sub-dive");
    this.surfacedSubs.set(unit.id(), now);
  }

  private onMirvWarheadDetonation(unit: UnitView): void {
    if (unit.isActive()) return;
    if (!unit.reachedTarget()) return;
    const tick = this.game.ticks();
    if (tick - this.lastMirvHitSoundTick < MIRV_HIT_SOUND_INTERVAL_TICKS) {
      return;
    }
    this.lastMirvHitSoundTick = tick;
    this.emit("mirv-hit", this.gainAt(unit.tile()));
  }

  private onCreated(unit: UnitView): void {
    const myPlayer = this.game.myPlayer();
    switch (unit.type()) {
      case UnitType.AtomBomb:
        this.emit("atom-launch", this.gainAt(unit.tile()));
        this.nuclearAlarm("siren-atom");
        break;
      case UnitType.HydrogenBomb:
        this.emit("hydrogen-launch", this.gainAt(unit.tile()));
        this.nuclearAlarm("siren-hydrogen");
        break;
      case UnitType.MIRV:
        this.emit("mirv-launch", this.gainAt(unit.tile()));
        this.nuclearAlarm("siren-mirv");
        break;
      case UnitType.RailgunShot:
        // It charges on the gun for 10 s first; the shot cue plays when it
        // leaves (onRailgunShot).
        this.chargingShots.set(unit.id(), unit.tile());
        this.emit("railgun-charge");
        this.nuclearAlarm("siren-railgun");
        break;
      case UnitType.Warship:
        if (unit.owner() === myPlayer) this.emit("build-warship");
        break;
      case UnitType.City:
        if (unit.owner() === myPlayer) this.emit("build-city");
        break;
      case UnitType.Port:
        if (unit.owner() === myPlayer) this.emit("build-port");
        break;
      case UnitType.DefensePost:
        if (unit.owner() === myPlayer) this.emit("build-defense-post");
        break;
      case UnitType.SAMLauncher:
        if (unit.owner() === myPlayer) this.emit("sam-built");
        break;
      case UnitType.MissileSilo:
        if (unit.owner() === myPlayer) this.emit("silo-built");
        break;
      case UnitType.Factory:
        if (unit.owner() === myPlayer) this.emit("build-factory");
        break;
      case UnitType.TransportShip:
        if (unit.owner() === myPlayer) this.emit("transport-ship");
        break;
    }
  }

  /**
   * Drops entries for structures that are gone.
   *
   * No cue can be lost to this. GameView only removes a unit once it is
   * inactive (it queues the id on the tick isActive() goes false), so both
   * arms of the test below mean destroyed, and a destroyed structure never
   * comes back to gain a station. The sweep is the same condition
   * handleTrainStation already applies, catching the units whose final update
   * never reached it.
   *
   * Nor can one be replayed, which is what the `prev === false` check in
   * handleTrainStation is for rather than a plain falsy test: a structure
   * whose entry has gone reads as undefined, not false, so it is treated like
   * one first seen with a station already and stays silent.
   */
  private pruneTrainStations(): void {
    const tick = this.game.ticks();
    if (
      tick - this.lastTrainStationSweepTick <
      TRAIN_STATION_SWEEP_INTERVAL_TICKS
    ) {
      return;
    }
    this.lastTrainStationSweepTick = tick;
    for (const id of this.hadTrainStation.keys()) {
      const unit = this.game.unit(id);
      if (unit === undefined || !unit.isActive()) {
        this.hadTrainStation.delete(id);
      }
    }
  }

  private handleTrainStation(unit: UnitView): void {
    if (!unit.isActive()) {
      this.hadTrainStation.delete(unit.id());
      return;
    }
    const hasStation = unit.hasTrainStation();
    const prev = this.hadTrainStation.get(unit.id());
    if (prev === false && hasStation && unit.owner() === this.game.myPlayer()) {
      const tick = this.game.ticks();
      if (
        tick - this.lastTrainStationSoundTick >=
        TRAIN_STATION_SOUND_INTERVAL_TICKS
      ) {
        this.lastTrainStationSoundTick = tick;
        this.emit("build-train-station");
      }
    }
    this.hadTrainStation.set(unit.id(), hasStation);
  }

  private onNukeDetonation(unit: UnitView, sound: SoundEffect): void {
    if (unit.isActive()) return;
    if (!unit.reachedTarget()) return;
    this.emit(sound, this.gainAt(unit.tile()));
  }

  /**
   * Frente Orbital: full volume on screen, fading with the distance beyond
   * the edge of the view (never quite silent).
   */
  private gainAt(tile: number): number {
    const v = frenteFx.view;
    const dx = Math.max(0, Math.abs(this.game.x(tile) - v.cx) - v.halfW);
    const dy = Math.max(0, Math.abs(this.game.y(tile) - v.cy) - v.halfH);
    if (dx === 0 && dy === 0) return 1;
    const reach = Math.max(v.halfW, v.halfH) * 2.5;
    return Math.max(0.12, 1 - Math.hypot(dx, dy) / reach);
  }

  private emit(sound: SoundEffect, gain = 1): void {
    // Explosions: one of a few variants at random (cosmetic only).
    const variants = VARIANTS[sound];
    const pick =
      variants === undefined
        ? sound
        : variants[Math.floor(Math.random() * variants.length)];
    this.eventBus.emit(new PlaySoundEffectEvent(pick, gain));
  }
}
