import { assetUrl } from "@openfront/shared/AssetUrls";
import { GameEvent } from "@openfront/shared/EventBus";
import { AudioCategory } from "../UserSettings";

export type SoundEffect =
  | "ka-ching"
  | "conquered"
  | "atom-hit"
  | "atom-launch"
  | "hydrogen-hit"
  | "hydrogen-launch"
  | "mirv-launch"
  | "alliance-suggested"
  | "alliance-broken"
  | "build-port"
  | "build-city"
  | "build-defense-post"
  | "build-warship"
  | "sam-built"
  | "silo-built"
  | "message"
  | "click"
  | "click-1"
  | "click-2"
  | "click-3"
  | "slider"
  | "alliance-accepted"
  | "alliance-declined"
  | "build-factory"
  | "build-train-station"
  | "transport-ship"
  | "nuke-warning"
  | "siren-atom"
  | "siren-hydrogen"
  | "siren-mirv"
  | "siren-railgun"
  | "pulse-shield"
  | "storm-thunder"
  | "atom-hit-2"
  | "atom-hit-3"
  | "hydrogen-hit-2"
  | "hydrogen-hit-3"
  | "mirv-hit-2"
  | "mirv-hit-3"
  | "siren-mass"
  | "fire-crackle"
  | "quake-rumble"
  | "tsunami-wave"
  | "hurricane-wind"
  | "volcano-erupt"
  | "alien-alarm"
  | "shield-up"
  | "shield-deflect"
  | "shield-stop"
  | "shield-fail"
  | "sub-dive"
  | "railgun-shot"
  | "railgun-charge"
  | "railgun-impact"
  | "mirv-hit"
  | "spawn"
  | "game-start"
  | "victory"
  | "defeat";

export const soundEffectUrls: ReadonlyMap<SoundEffect, string> = new Map([
  ["ka-ching", assetUrl("sounds/effects/ka-ching.mp3")],
  ["conquered", assetUrl("sounds/effects/conquered.mp3")],
  ["atom-hit", assetUrl("sounds/effects/atom-hit.mp3")],
  ["atom-launch", assetUrl("sounds/effects/atom-launch.mp3")],
  ["hydrogen-hit", assetUrl("sounds/effects/hydrogen-hit.mp3")],
  ["hydrogen-launch", assetUrl("sounds/effects/hydrogen-launch.mp3")],
  ["mirv-launch", assetUrl("sounds/effects/mirv-launch.mp3")],
  ["alliance-suggested", assetUrl("sounds/effects/alliance-suggested.mp3")],
  ["alliance-broken", assetUrl("sounds/effects/alliance-broken.mp3")],
  ["build-port", assetUrl("sounds/effects/build-port.mp3")],
  ["build-city", assetUrl("sounds/effects/build-city.mp3")],
  ["build-defense-post", assetUrl("sounds/effects/build-defense-post.mp3")],
  ["build-warship", assetUrl("sounds/effects/build-warship.mp3")],
  ["sam-built", assetUrl("sounds/effects/sam-built.mp3")],
  ["silo-built", assetUrl("sounds/effects/silo-built.mp3")],
  // Same morse-code cue as the alliance request, per the designer's notes.
  // One asset, two registry entries, rather than two identical files.
  ["message", assetUrl("sounds/effects/alliance-suggested.mp3")],
  ["click", assetUrl("sounds/effects/click.mp3")],
  ["click-1", assetUrl("sounds/effects/click-1.mp3")],
  ["click-2", assetUrl("sounds/effects/click-2.mp3")],
  ["click-3", assetUrl("sounds/effects/click-3.mp3")],
  ["slider", assetUrl("sounds/effects/slider.mp3")],
  ["alliance-accepted", assetUrl("sounds/effects/alliance-accepted.mp3")],
  ["alliance-declined", assetUrl("sounds/effects/alliance-declined.mp3")],
  ["build-factory", assetUrl("sounds/effects/build-factory.mp3")],
  ["build-train-station", assetUrl("sounds/effects/build-train-station.mp3")],
  ["transport-ship", assetUrl("sounds/effects/transport-ship.mp3")],
  ["nuke-warning", assetUrl("sounds/effects/nuke-warning.mp3")],
  // Frente Orbital (synthesised by scripts/frente/make_sounds.py).
  ["siren-atom", assetUrl("sounds/effects/siren-atom.mp3")],
  ["siren-hydrogen", assetUrl("sounds/effects/siren-hydrogen.mp3")],
  ["siren-mirv", assetUrl("sounds/effects/siren-mirv.mp3")],
  ["siren-railgun", assetUrl("sounds/effects/siren-railgun.mp3")],
  ["pulse-shield", assetUrl("sounds/effects/pulse-shield.mp3")],
  ["storm-thunder", assetUrl("sounds/effects/storm-thunder.mp3")],
  ["atom-hit-2", assetUrl("sounds/effects/atom-hit-2.mp3")],
  ["atom-hit-3", assetUrl("sounds/effects/atom-hit-3.mp3")],
  ["hydrogen-hit-2", assetUrl("sounds/effects/hydrogen-hit-2.mp3")],
  ["hydrogen-hit-3", assetUrl("sounds/effects/hydrogen-hit-3.mp3")],
  ["mirv-hit-2", assetUrl("sounds/effects/mirv-hit-2.mp3")],
  ["mirv-hit-3", assetUrl("sounds/effects/mirv-hit-3.mp3")],
  ["siren-mass", assetUrl("sounds/effects/siren-mass.mp3")],
  ["fire-crackle", assetUrl("sounds/effects/fire-crackle.mp3")],
  ["quake-rumble", assetUrl("sounds/effects/quake-rumble.mp3")],
  ["tsunami-wave", assetUrl("sounds/effects/tsunami-wave.mp3")],
  ["hurricane-wind", assetUrl("sounds/effects/hurricane-wind.mp3")],
  ["volcano-erupt", assetUrl("sounds/effects/volcano-erupt.mp3")],
  ["alien-alarm", assetUrl("sounds/effects/alien-alarm.mp3")],
  ["shield-up", assetUrl("sounds/effects/shield-up.mp3")],
  ["shield-deflect", assetUrl("sounds/effects/shield-deflect.mp3")],
  ["shield-stop", assetUrl("sounds/effects/shield-stop.mp3")],
  ["shield-fail", assetUrl("sounds/effects/shield-fail.mp3")],
  ["sub-dive", assetUrl("sounds/effects/sub-dive.mp3")],
  ["railgun-shot", assetUrl("sounds/effects/railgun-shot.mp3")],
  ["railgun-charge", assetUrl("sounds/effects/railgun-charge.mp3")],
  ["railgun-impact", assetUrl("sounds/effects/railgun-impact.mp3")],
  ["mirv-hit", assetUrl("sounds/effects/mirv-hit.mp3")],
  ["spawn", assetUrl("sounds/effects/spawn.mp3")],
  ["game-start", assetUrl("sounds/effects/game-start.mp3")],
  ["victory", assetUrl("sounds/effects/victory.mp3")],
  ["defeat", assetUrl("sounds/effects/defeat.mp3")],
]);

export type AmbienceTrack = "city" | "factory" | "missile-silo" | "sam-silo";

export const ambienceUrls: ReadonlyMap<AmbienceTrack, string> = new Map([
  ["city", assetUrl("sounds/ambience/city.mp3")],
  ["factory", assetUrl("sounds/ambience/factory.mp3")],
  ["missile-silo", assetUrl("sounds/ambience/missile-silo.mp3")],
  ["sam-silo", assetUrl("sounds/ambience/sam-silo.mp3")],
]);

export class PlaySoundEffectEvent implements GameEvent {
  constructor(
    public readonly effect: SoundEffect,
    /** Frente Orbital: 0–1, lower for far-away or off-screen events. */
    public readonly gain: number = 1,
  ) {}
}

/**
 * Mixer channel a cue plays on. "master" is the global trim and "music" is
 * owned by the two looping tracks, so neither is ever a cue's channel.
 */
export type CueCategory = Exclude<AudioCategory, "master" | "music">;

// Exhaustive by type: adding a SoundEffect without a channel fails to compile.
const CUE_CATEGORY: Record<SoundEffect, Exclude<CueCategory, "ambience">> = {
  // Interface — frequent, information-free, first thing people turn off.
  click: "interface",
  "click-1": "interface",
  "click-2": "interface",
  "click-3": "interface",
  slider: "interface",

  // Alerts — things the player needs to know, which is why they stay audible
  // when the window is unfocused unless that is turned off.
  "nuke-warning": "alerts",
  "siren-atom": "alerts",
  "siren-hydrogen": "alerts",
  "siren-mirv": "alerts",
  "siren-railgun": "alerts",
  "pulse-shield": "effects",
  "storm-thunder": "effects",
  "atom-hit-2": "effects",
  "atom-hit-3": "effects",
  "hydrogen-hit-2": "effects",
  "hydrogen-hit-3": "effects",
  "mirv-hit-2": "effects",
  "mirv-hit-3": "effects",
  "siren-mass": "alerts",
  "fire-crackle": "effects",
  "quake-rumble": "effects",
  "tsunami-wave": "effects",
  "hurricane-wind": "effects",
  "volcano-erupt": "effects",
  "alien-alarm": "alerts",
  "shield-up": "effects",
  "shield-deflect": "effects",
  "shield-stop": "effects",
  "shield-fail": "effects",
  "sub-dive": "effects",
  "alliance-suggested": "alerts",
  "alliance-accepted": "alerts",
  "alliance-declined": "alerts",
  "alliance-broken": "alerts",
  message: "alerts",

  // Effects — the world and the player's own actions.
  "atom-launch": "effects",
  "atom-hit": "effects",
  "hydrogen-launch": "effects",
  "hydrogen-hit": "effects",
  "mirv-launch": "effects",
  "railgun-shot": "effects",
  "railgun-charge": "effects",
  "railgun-impact": "effects",
  "mirv-hit": "effects",
  "ka-ching": "effects",
  conquered: "effects",
  "build-port": "effects",
  "build-city": "effects",
  "build-defense-post": "effects",
  "build-warship": "effects",
  "build-factory": "effects",
  "build-train-station": "effects",
  "sam-built": "effects",
  "silo-built": "effects",
  "transport-ship": "effects",
  spawn: "effects",
  "game-start": "effects",
  victory: "effects",
  defeat: "effects",
};

/** Channel of a cue. A pure function of the name — call sites never choose. */
export function categoryOf(name: SoundEffect | AmbienceTrack): CueCategory {
  return ambienceUrls.has(name as AmbienceTrack)
    ? "ambience"
    : CUE_CATEGORY[name as SoundEffect];
}

export class SetAmbienceEvent implements GameEvent {
  /**
   * @param gain 0-1 zoom envelope from AmbienceController, multiplied by the
   *   ambience channel volume. Aiden's spec is -20 dB under the cues at the
   *   deepest zoom, fading to silence as the player pulls back; see
   *   AMBIENCE_PEAK_GAIN for why that lands at 0.3 rather than 0.1.
   */
  constructor(
    public readonly track: AmbienceTrack | null,
    public readonly gain: number = 1,
  ) {}
}
