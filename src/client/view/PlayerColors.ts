/**
 * A player's territory and border colours. PlayerView uses this for live
 * players and the replay viewer (ReplayPalette) for a replay's, so both
 * draw a player the same way.
 */

import type { Team } from "@openfront/engine-api/game/GameTypes";
import type { PlayerCosmetics } from "@openfront/shared/WireSchemas";
import { type Colord, colord } from "colord";
import type { Theme } from "../theme/ThemeProvider";

/**
 * The theme's colours unless a colour or pattern cosmetic overrides them.
 * In team games the territory keeps the team colour. `themed` is the
 * theme's territory colour for the player (Theme.territoryColor), and
 * `focused` whether they're the local player, whose border stands out.
 */
export function resolvePlayerColors(
  theme: Pick<Theme, "borderColor" | "focusedBorderColor">,
  themed: Colord,
  cosmetics: PlayerCosmetics,
  team: Team | null,
  focused: boolean,
): { territory: Colord; border: Colord } {
  // Frente Orbital: a nation's own colours — the main one for its land and
  // units, the first secondary for its borders. Team games keep the team
  // colour on the land so teams stay readable.
  if (cosmetics.frente) {
    const [main, second] = cosmetics.frente.colors;
    return {
      territory: team === null ? colord(main) : themed,
      border: colord(second),
    };
  }
  const themedBorder = theme.borderColor(themed);
  // A pattern without a palette of its own is drawn in the theme's colours.
  const palette = cosmetics.pattern
    ? (cosmetics.pattern.colorPalette ?? {
        primaryColor: themed.toHex(),
        secondaryColor: themedBorder.toHex(),
      })
    : undefined;
  const territory =
    team === null
      ? colord(
          cosmetics.color?.color ?? palette?.primaryColor ?? themed.toHex(),
        )
      : themed;
  const border = colord(
    palette?.secondaryColor ??
      cosmetics.color?.color ??
      (focused ? theme.focusedBorderColor() : themedBorder).toHex(),
  );
  return { territory, border };
}
