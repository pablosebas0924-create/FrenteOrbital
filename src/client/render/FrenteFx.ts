/**
 * Frente Orbital — cosmetic effects the battle feed hands to the renderer:
 * the weather on the map (storms, wildfires, hurricanes, ash clouds), short
 * shock effects (earthquakes, tsunamis, eruptions), pulse-shield domes, and
 * how dark it is (the day/night cycle). Written by FrenteBattleFeed as game
 * updates arrive, read by LightningPass, UnitPass and the night composite
 * each frame. Purely visual; nothing here feeds back into the simulation.
 */
export interface FxStorm {
  id: number;
  x: number;
  y: number;
  radius: number;
}

export interface FxHurricane extends FxStorm {
  strength: number;
}

/**
 * Everything drawn as storm clouds: hurricanes, and the ordinary storms as
 * smaller, weaker cloud masses (ids kept apart from the hurricanes').
 */
export const STORM_ID_BASE = 1_000_000;

export function cloudStorms(): FxHurricane[] {
  const out: FxHurricane[] = [...frenteFx.hurricanes];
  for (const s of frenteFx.storms) {
    out.push({ ...s, id: STORM_ID_BASE + s.id, strength: 55 });
  }
  return out;
}

export type ShieldPulseKind = "deflect" | "stop" | "fail" | "up";

export interface FxShieldPulse {
  x: number;
  y: number;
  radius: number;
  kind: ShieldPulseKind;
  /** Where the railgun slug met the dome. */
  hitX?: number;
  hitY?: number;
  /** Where the slug went on: bounced off (deflect) or through (fail). */
  toX?: number;
  toY?: number;
  /** performance.now() when it fired. */
  at: number;
}

/**
 * "warning": a phenomenon announced there, about to strike. "debt_collapse":
 * a nation sinking under its debt; "riot": a debt riot tearing a border.
 */
export type ShockKind =
  | "quake"
  | "tsunami"
  | "volcano"
  | "alien"
  | "warning"
  | "debt_collapse"
  | "riot";

export interface FxShock {
  x: number;
  y: number;
  radius: number;
  kind: ShockKind;
  at: number;
  /** How long it shows (ms); each kind has its own default. */
  dur?: number;
}

/** Alien saucers coming down from the sky onto their landing sites. */
export interface FxMothership {
  sites: { x: number; y: number }[];
  /** Saucer size in tiles (half its width). */
  size: number;
  /** performance.now() when they appeared. */
  at: number;
  /** How long (ms) until they touch down. */
  descent: number;
}

export const frenteFx = {
  /** Which world the game is on (see PlanetRules): changes some looks. */
  planet: "earth" as "earth" | "moon" | "mars",
  motherships: [] as FxMothership[],
  storms: [] as FxStorm[],
  fires: [] as FxStorm[],
  hurricanes: [] as FxHurricane[],
  ash: [] as FxStorm[],
  pulses: [] as FxShieldPulse[],
  shocks: [] as FxShock[],
  /** 0 = full day, 1 = deep night. */
  night: 0,
  /** The Christmas edition: snow on the ground and roofs, sleighs. */
  winter: false,
  /** smallIDs of the alien factions (their buildings are drawn their way). */
  alienOwners: new Set<number>(),
  /** Units the fog of war hides (enemy submarines, enemies in the dark). */
  hidden: new Set<number>(),
  /** Screen shake left (ms timestamp until which the camera shakes). */
  shakeUntil: 0,
  /** What the camera shows (world tiles), for sound attenuation. */
  view: { cx: 0, cy: 0, halfW: 1e9, halfH: 1e9 },
  reset(): void {
    this.motherships = [];
    this.storms = [];
    this.fires = [];
    this.hurricanes = [];
    this.ash = [];
    this.pulses = [];
    this.shocks = [];
    this.night = 0;
    this.winter = false;
    this.hidden = new Set();
    this.alienOwners = new Set();
    this.shakeUntil = 0;
  },
  hasAnything(): boolean {
    return (
      this.storms.length > 0 ||
      this.fires.length > 0 ||
      this.hurricanes.length > 0 ||
      this.ash.length > 0 ||
      this.pulses.length > 0 ||
      this.shocks.length > 0 ||
      this.motherships.length > 0
    );
  },
};

/**
 * Night level (0–1) at a game tick, for a cycle of `dayMinutes` of day and
 * `nightMinutes` of night with smooth dusks and dawns. Ticks are 100 ms.
 */
export function nightLevel(
  ticks: number,
  dayMinutes: number,
  nightMinutes: number,
): number {
  const day = Math.max(1, dayMinutes) * 600;
  const night = Math.max(1, nightMinutes) * 600;
  const t = ticks % (day + night);
  // Dusk takes the last fifth of the day, dawn the last fifth of the night.
  const dusk = day * 0.2;
  const dawn = night * 0.2;
  if (t < day - dusk) return 0;
  if (t < day) return smooth((t - (day - dusk)) / dusk);
  if (t < day + night - dawn) return 1;
  return 1 - smooth((t - (day + night - dawn)) / dawn);
}

function smooth(x: number): number {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
}
