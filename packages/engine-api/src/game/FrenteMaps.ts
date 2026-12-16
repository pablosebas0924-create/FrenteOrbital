import { GameMapType } from "./Maps.gen";

/**
 * Frente Orbital — the maps the game offers: the Earth (normal, 4000 and
 * 10000) and the two planets. Every other stock map stays in the files but
 * is never listed, picked or dealt.
 */
export const FRENTE_MAPS: readonly GameMapType[] = [
  GameMapType.World,
  GameMapType.World4000,
  GameMapType.World10000,
  GameMapType.LunaFrente,
  GameMapType.MarteFrente,
];

/** Maps still being tried out: the picker marks them "in testing". */
export const TESTING_MAPS: ReadonlySet<GameMapType> = new Set([
  GameMapType.LunaFrente,
  GameMapType.MarteFrente,
]);

/** Which world a map is on: each has its own rules (PlanetRules). */
export type Planet = "earth" | "moon" | "mars";

export function planetOf(map: string): Planet {
  if (map === GameMapType.LunaFrente) return "moon";
  if (map === GameMapType.MarteFrente) return "mars";
  return "earth";
}
