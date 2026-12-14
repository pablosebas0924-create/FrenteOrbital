import { Platform } from "./Platform";

/**
 * Frente Orbital — which device the game runs on, picked by the player at
 * start (a phone, a laptop or a desktop PC). It sets how much the game asks
 * of the device: frame rate, render resolution, how rich the effects are and
 * how detailed the replay recording is. Purely client side: it never touches
 * the simulation, so players on different devices stay in sync.
 */
export type DeviceKind = "mobile" | "laptop" | "pc";

export interface DeviceProfile {
  /** Frames drawn per second at most. */
  maxFps: number;
  /** Cap on the render resolution (device pixels per CSS pixel). */
  dprCap: number;
  /** 0–1: how many particles the weather and shield effects draw. */
  fxDetail: number;
  /** Replay: cells across the recorded map, and game ticks between frames. */
  replayGrid: number;
  replayFrameTicks: number;
  /** Lines the battle feed shows at once. */
  feedLines: number;
  /** Screen shake on quakes, eruptions and landings. */
  shake: boolean;
}

const PROFILES: Record<DeviceKind, DeviceProfile> = {
  mobile: {
    maxFps: 30,
    dprCap: 1.25,
    fxDetail: 0.35,
    replayGrid: 200,
    replayFrameTicks: 40,
    feedLines: 3,
    shake: false,
  },
  laptop: {
    maxFps: 45,
    dprCap: 1.5,
    fxDetail: 0.65,
    replayGrid: 280,
    replayFrameTicks: 30,
    feedLines: 5,
    shake: true,
  },
  pc: {
    maxFps: 0, // no cap: the screen's refresh rate
    dprCap: 2,
    fxDetail: 1,
    replayGrid: 360,
    replayFrameTicks: 20,
    feedLines: 6,
    shake: true,
  },
};

// Not dotted like a translation key (the translation test reads those).
const STORAGE_KEY = "frenteOrbitalDevice";
export const DEVICE_CHANGED_EVENT = "frente-device-changed";

function isKind(x: unknown): x is DeviceKind {
  return x === "mobile" || x === "laptop" || x === "pc";
}

/** The device the player picked, or null if they haven't yet. */
export function chosenDeviceKind(): DeviceKind | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return isKind(v) ? v : null;
  } catch {
    return null;
  }
}

/** Best guess before the player picks: phones and tablets are "mobile". */
export function guessDeviceKind(): DeviceKind {
  if (Platform.isIOS || Platform.isAndroid) return "mobile";
  if (Platform.isTouch && !Platform.isDesktopWidth) return "mobile";
  if (typeof navigator !== "undefined") {
    const cores = navigator.hardwareConcurrency ?? 8;
    if (cores <= 4) return "laptop";
  }
  return "pc";
}

export function deviceKind(): DeviceKind {
  return chosenDeviceKind() ?? guessDeviceKind();
}

export function setDeviceKind(kind: DeviceKind): void {
  try {
    localStorage.setItem(STORAGE_KEY, kind);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  current = PROFILES[kind];
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(DEVICE_CHANGED_EVENT));
  }
}

let current: DeviceProfile | null = null;

/** The settings for the chosen (or guessed) device. */
export function deviceProfile(): DeviceProfile {
  current ??= PROFILES[deviceKind()];
  return current;
}

export function profileFor(kind: DeviceKind): DeviceProfile {
  return PROFILES[kind];
}
