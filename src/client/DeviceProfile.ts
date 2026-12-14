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
/** Fired when a game's renderer starts: an open device question closes. */
export const DEVICE_LOCKED_EVENT = "frente-device-locked";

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
  // While a game is drawing, the new choice waits for the next game: the
  // renderer sized its canvas and camera with the old resolution.
  if (!locked) current = PROFILES[kind];
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(DEVICE_CHANGED_EVENT));
  }
}

let current: DeviceProfile | null = null;
let locked = false;

/**
 * Called when a game's renderer starts: the profile stays fixed until
 * unlockDeviceProfile(), so the resolution can't change under the canvas.
 */
export function lockDeviceProfile(): void {
  current ??= PROFILES[deviceKind()];
  locked = true;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(DEVICE_LOCKED_EVENT));
  }
}

/** Called when the game's renderer stops: a choice made meanwhile applies. */
export function unlockDeviceProfile(): void {
  locked = false;
  current = PROFILES[deviceKind()];
}

export function isDeviceProfileLocked(): boolean {
  return locked;
}

/** The settings for the chosen (or guessed) device. */
export function deviceProfile(): DeviceProfile {
  current ??= PROFILES[deviceKind()];
  return current;
}

export function profileFor(kind: DeviceKind): DeviceProfile {
  return PROFILES[kind];
}

/**
 * Frame cap for a requestAnimationFrame loop: says whether to draw this
 * frame. It carries the leftover time forward, so a 45 fps cap on a 60 Hz
 * screen draws 3 frames out of 4 (45 fps), not every other one (30 fps).
 */
export class FrameCap {
  private next = -Infinity;

  shouldDraw(nowMs: number, maxFps: number): boolean {
    if (maxFps <= 0) return true;
    const interval = 1000 / maxFps;
    // 1 ms of slack: rAF timestamps jitter around the refresh period.
    if (nowMs < this.next - 1) return false;
    // Fell behind (tab hidden, long frame): restart the schedule from now.
    this.next =
      nowMs - this.next > interval ? nowMs + interval : this.next + interval;
    return true;
  }
}
