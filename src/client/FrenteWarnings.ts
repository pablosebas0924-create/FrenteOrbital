import { FrenteEventUpdate } from "@openfront/engine-api/game/GameUpdates";
import { GameView } from "./view";

/** Events that announce a phenomenon before it strikes. */
export const WARNING_KINDS: ReadonlySet<string> = new Set([
  "quake_warning",
  "volcano_warning",
  "tsunami_warning",
  "hurricane_warning",
  "meteor_warning",
]);

export function isWarning(e: FrenteEventUpdate): boolean {
  return WARNING_KINDS.has(e.kind);
}

/**
 * Frente Orbital: whether a warned phenomenon threatens the local player —
 * some of their land lies inside the area it will hit (sampled on a grid,
 * so it stays cheap on big areas).
 */
export function warningHitsMe(game: GameView, e: FrenteEventUpdate): boolean {
  const me = game.myPlayer();
  if (me === null || e.tile === null) return false;
  const mine = me.smallID();
  const cx = game.x(e.tile);
  const cy = game.y(e.tile);
  const radius = Math.max(1, e.points?.[0] ?? 10);
  const step = Math.max(1, Math.floor(radius / 5));
  for (let dy = -radius; dy <= radius; dy += step) {
    for (let dx = -radius; dx <= radius; dx += step) {
      if (dx * dx + dy * dy > radius * radius) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (!game.isValidCoord(x, y)) continue;
      if (game.ownerID(game.ref(x, y)) === mine) return true;
    }
  }
  return false;
}
